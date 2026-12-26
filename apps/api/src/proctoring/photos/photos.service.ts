import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  computerPhotoKindSchema,
  type DeskItem,
  foundObjectSchema,
  phonePhotoKindSchema,
  type PhotoCheck,
  type PhotoKind,
  type ProctoringPhotos,
  type ReservePhoto,
} from '@project-c/contracts';
import {
  type Database,
  proctoringPhones,
  proctoringPhotos,
  proctoringSessions,
} from '@project-c/database';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  not,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { DATABASE } from '../../database/database.module.js';
import type { Uploader } from '../proctoring.service.js';
import { RecordingStorage } from '../recording-storage.js';
import { hashAccessToken } from '../session-access.js';
import {
  areFilesClosed,
  assertFilesOpen,
  checkFilesOpen,
  filesColumns,
  toFilesResponse,
} from '../session-files.js';
import { isNotExpired, type Transaction } from '../session-state.js';
import {
  CHECKED_KINDS,
  getCheckStatus,
  hasUnansweredObjects,
  isCheckExpired,
  pickDeskItems,
} from './photo-check.js';
import { getPhotoKey } from './photo-key.js';

const KINDS_BY_DEVICE: Readonly<
  Record<Uploader['device'], readonly PhotoKind[]>
> = {
  computer: computerPhotoKindSchema.options,
  phone: phonePhotoKindSchema.options,
};

/** 휴대폰을 세우면 화면이 보이지 않으므로 배치 사진은 컴퓨터에서도 확인한다. */
const ACCEPTED_KINDS: Readonly<
  Record<Uploader['device'], readonly PhotoKind[]>
> = { computer: ['placement'], phone: CHECKED_KINDS };

/** 바로 앞의 순서만 알려 주면 되므로 이보다 뒤는 세지 않는다. */
const MAX_QUEUE_LENGTH = 100;

const foundObjectsSchema = z.array(foundObjectSchema);

/** 시작하기 전에 찍은 사진과 영상. 같은 종류를 다시 찍으면 마지막 것만 남긴다. */
@Injectable()
export class PhotosService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: RecordingStorage,
  ) {}

  /** 업로드할 주소를 준다. 이미 받은 사진이면 null을 돌려준다. */
  async reservePhoto(
    sessionId: string,
    photo: ReservePhoto,
  ): Promise<string | null> {
    await this.db.transaction(async (tx) => {
      await lockUnstartedSession(tx, sessionId);
      await tx
        .insert(proctoringPhotos)
        .values({
          id: photo.id,
          sessionId,
          kind: photo.kind,
          mimeType: photo.mimeType,
          byteSize: photo.byteSize,
        })
        .onConflictDoNothing();
    });
    // 다른 감독이나 다른 종류의 사진과 ID가 같으면 그 파일을 덮어쓰지 못하게 한다.
    const saved = await this.findPhoto(sessionId, photo.id, [photo.kind]);
    if (saved.uploadedAt !== null) {
      return null;
    }
    return this.storage.createUploadUrl({
      key: getPhotoKey(sessionId, photo.id),
      mimeType: saved.mimeType,
      byteSize: saved.byteSize,
    });
  }

  /**
   * 저장소에 파일이 온전히 있을 때만 받은 것으로 적는다.
   * 확인하는 사이에 시작하거나 휴대폰을 바꿀 수 있다. 시작과 휴대폰 연결도 감독의 행을 고치므로,
   * 그 행을 잠근 다음 상태와 권한을 다시 본다.
   */
  async confirmPhoto(
    sessionId: string,
    photoId: string,
    { device, accessToken }: Uploader,
  ): Promise<void> {
    if (accessToken === undefined) {
      throw new NotFoundException();
    }
    await assertFilesOpen(this.db, sessionId);
    const kinds = KINDS_BY_DEVICE[device];
    const photo = await this.findPhoto(sessionId, photoId, kinds);
    if (photo.uploadedAt === null) {
      const byteSize = await this.storage.findByteSize(
        getPhotoKey(sessionId, photoId),
      );
      if (byteSize !== photo.byteSize) {
        throw new ConflictException('저장소에 사진이 없습니다.');
      }
      const confirmed = await this.db.transaction(async (tx) => {
        await lockUnstartedSession(tx, sessionId);
        const received = await tx
          .update(proctoringPhotos)
          .set({ uploadedAt: sql`now()` })
          .from(proctoringSessions)
          .where(
            and(
              eq(proctoringPhotos.id, photoId),
              eq(proctoringPhotos.sessionId, sessionId),
              inArray(proctoringPhotos.kind, kinds),
              eq(proctoringSessions.id, proctoringPhotos.sessionId),
              isUploadedBy(tx, device, hashAccessToken(accessToken)),
            ),
          )
          .returning({ id: proctoringPhotos.id });
        if (received.length > 0) {
          // 앞의 사진을 지우지 못해도 그 사진의 확인으로 시작하지 못하게 한다.
          await tx
            .update(proctoringPhotos)
            .set({ acceptedAt: null })
            .where(
              and(
                eq(proctoringPhotos.sessionId, sessionId),
                eq(proctoringPhotos.kind, photo.kind),
                ne(proctoringPhotos.id, photoId),
              ),
            );
        }
        return received;
      });
      if (confirmed.length === 0) {
        throw new ConflictException('더 받을 수 없는 사진입니다.');
      }
    }
    await this.deleteReplacedPhotos(sessionId, photo.kind);
  }

  /** 책상을 정리하며 하나씩 확인한 물건을 적는다. 다시 보내면 바꾼다. */
  async saveChecklist(
    sessionId: string,
    clearedItems: readonly DeskItem[],
    accessToken: string | undefined,
  ): Promise<void> {
    if (accessToken === undefined) {
      throw new NotFoundException();
    }
    await this.db.transaction(async (tx) => {
      await lockUnstartedSession(tx, sessionId);
      const saved = await tx
        .update(proctoringSessions)
        .set({ clearedItems: pickDeskItems(clearedItems) })
        .where(
          and(
            eq(proctoringSessions.id, sessionId),
            isUploadedBy(tx, 'phone', hashAccessToken(accessToken)),
          ),
        )
        .returning({ id: proctoringSessions.id });
      if (saved.length === 0) {
        throw new ConflictException('다른 휴대폰으로 바꿨습니다.');
      }
    });
  }

  /**
   * 응시자가 책상이나 배치 사진을 확인하고 넘어간다. 확인하고 있는 동안에는 넘어갈 수 없지만, 기한이 있어 곧 풀린다.
   * 책상에서 찾은 물건은 모두 “없는 물건입니다”로 답해야 한다. 치웠으면 다시 찍어 올린다.
   * 사진을 다시 올리는 사이에 부를 수 있으므로 감독의 행을 잠근 다음 확인한다.
   */
  async acceptPhoto(
    sessionId: string,
    photoId: string,
    dismissedIndexes: readonly number[],
    { device, accessToken }: Uploader,
  ): Promise<void> {
    if (accessToken === undefined) {
      throw new NotFoundException();
    }
    await this.db.transaction(async (tx) => {
      await lockUnstartedSession(tx, sessionId);
      const [owned] = await tx
        .select({ id: proctoringSessions.id })
        .from(proctoringSessions)
        .where(
          and(
            eq(proctoringSessions.id, sessionId),
            isUploadedBy(tx, device, hashAccessToken(accessToken)),
          ),
        );
      const latest = await findLatestPhotos(tx, sessionId);
      const photo = latest.find(
        ({ id, kind }) =>
          id === photoId && ACCEPTED_KINDS[device].includes(kind),
      );
      if (!owned) {
        throw new NotFoundException();
      }
      if (!photo) {
        throw new NotFoundException();
      }
      const check = toCheck({ ...photo, dismissedIndexes }, 0);
      if (check.status === 'waiting' || check.status === 'checking') {
        throw new ConflictException('아직 사진을 확인하고 있습니다.');
      }
      if (hasUnansweredObjects(photo.kind, check.objects)) {
        throw new ConflictException('답하지 않은 물건이 있습니다.');
      }
      await tx
        .update(proctoringPhotos)
        .set({
          acceptedAt: sql`now()`,
          dismissedIndexes: check.objects.flatMap(({ isDismissed }, index) =>
            isDismissed ? [index] : [],
          ),
        })
        .where(eq(proctoringPhotos.id, photoId));
    });
  }

  /** 종류마다 마지막에 올린 사진. 지울 때가 지난 감독은 없는 것으로 본다. */
  async findPhotos(sessionId: string): Promise<ProctoringPhotos> {
    const [session] = await this.db
      .select(reviewColumns)
      .from(proctoringSessions)
      .where(and(eq(proctoringSessions.id, sessionId), isNotExpired));
    return this.readPhotos(session);
  }

  /** 감독 기록과 같은 응시를 고른다. 같은 초대로 여러 번 시작했으면 마지막 것이다. */
  async findPhotosByInvite(inviteToken: string): Promise<ProctoringPhotos> {
    const [session] = await this.db
      .select(reviewColumns)
      .from(proctoringSessions)
      .where(
        and(
          eq(proctoringSessions.inviteToken, inviteToken),
          isNotNull(proctoringSessions.startedAt),
          isNotExpired,
        ),
      )
      .orderBy(desc(proctoringSessions.startedAt))
      .limit(1);
    return this.readPhotos(session);
  }

  async createImageUrl(sessionId: string, photoId: string): Promise<string> {
    await assertFilesOpen(this.db, sessionId);
    const { photos } = await this.findPhotos(sessionId);
    if (!photos.some(({ id }) => id === photoId)) {
      throw new NotFoundException();
    }
    return this.storage.createDownloadUrl(getPhotoKey(sessionId, photoId));
  }

  /**
   * 마지막으로 받은 사진보다 먼저 찍은 것을 지운다. 신분증을 다시 찍는 이유는 덜 가려져서일 수 있다.
   * 파일을 지우지 못하면 실패로 응답한다. 행이 남아 있어 다시 확인하면 그때 다시 지운다.
   */
  private async deleteReplacedPhotos(
    sessionId: string,
    kind: PhotoKind,
  ): Promise<void> {
    const photos = await this.db
      .select({
        id: proctoringPhotos.id,
        uploadedAt: proctoringPhotos.uploadedAt,
      })
      .from(proctoringPhotos)
      .where(
        and(
          eq(proctoringPhotos.sessionId, sessionId),
          eq(proctoringPhotos.kind, kind),
        ),
      )
      .orderBy(desc(proctoringPhotos.createdAt), desc(proctoringPhotos.id));
    const latest = photos.findIndex(({ uploadedAt }) => uploadedAt !== null);
    const replacedIds = photos.slice(latest + 1).map(({ id }) => id);
    if (latest === -1 || replacedIds.length === 0) {
      return;
    }
    await this.storage.deleteFiles(
      replacedIds.map((id) => getPhotoKey(sessionId, id)),
    );
    await this.db
      .delete(proctoringPhotos)
      .where(
        and(
          eq(proctoringPhotos.sessionId, sessionId),
          inArray(proctoringPhotos.id, replacedIds),
        ),
      );
  }

  private async readPhotos(
    session:
      | (Parameters<typeof toFilesResponse>[0] & {
          readonly id: string;
          readonly clearedItems: readonly string[];
        })
      | undefined,
  ): Promise<ProctoringPhotos> {
    if (!session) {
      throw new NotFoundException();
    }
    const photos = await findLatestPhotos(this.db, session.id);
    const isWaiting = photos.some(
      (photo) => isChecked(photo) && getCheckStatus(photo) === 'waiting',
    );
    const queuedIds = isWaiting ? await this.findQueuedIds() : [];
    return {
      sessionId: session.id,
      files: toFilesResponse(session),
      clearedItems: pickDeskItems(session.clearedItems),
      photos: photos.map((photo) => ({
        id: photo.id,
        kind: photo.kind,
        createdAt: photo.createdAt.toISOString(),
        acceptedAt: photo.acceptedAt?.toISOString() ?? null,
        check: isChecked(photo)
          ? toCheck(photo, Math.max(0, queuedIds.indexOf(photo.id)))
          : null,
      })),
    };
  }

  /** 물건을 찾고 있거나 기다리는 사진. 먼저 확인할 순서다. */
  private async findQueuedIds(): Promise<string[]> {
    const queued = await this.db
      .select({ id: proctoringPhotos.id })
      .from(proctoringPhotos)
      .where(
        and(
          inArray(proctoringPhotos.kind, [...CHECKED_KINDS]),
          isNull(proctoringPhotos.foundObjects),
          isNull(proctoringPhotos.checkFailure),
          not(isCheckExpired),
        ),
      )
      .orderBy(asc(proctoringPhotos.uploadedAt))
      .limit(MAX_QUEUE_LENGTH);
    return queued.map(({ id }) => id);
  }

  private async findPhoto(
    sessionId: string,
    photoId: string,
    kinds: readonly PhotoKind[],
  ) {
    const [photo] = await this.db
      .select({
        kind: proctoringPhotos.kind,
        mimeType: proctoringPhotos.mimeType,
        byteSize: proctoringPhotos.byteSize,
        uploadedAt: proctoringPhotos.uploadedAt,
      })
      .from(proctoringPhotos)
      .where(
        and(
          eq(proctoringPhotos.id, photoId),
          eq(proctoringPhotos.sessionId, sessionId),
          inArray(proctoringPhotos.kind, kinds),
        ),
      );
    if (!photo) {
      throw new NotFoundException();
    }
    return photo;
  }
}

const reviewColumns = {
  id: proctoringSessions.id,
  clearedItems: proctoringSessions.clearedItems,
  ...filesColumns,
};

const photoColumns = {
  id: proctoringPhotos.id,
  kind: proctoringPhotos.kind,
  createdAt: proctoringPhotos.createdAt,
  acceptedAt: proctoringPhotos.acceptedAt,
  checkStartedAt: proctoringPhotos.checkStartedAt,
  checkFailure: proctoringPhotos.checkFailure,
  foundObjects: proctoringPhotos.foundObjects,
  dismissedIndexes: proctoringPhotos.dismissedIndexes,
  isExpired: isCheckExpired,
};

/**
 * 시작하기 전에 휴대폰을 바꾸면 이전 자리에서 찍은 배치 사진은 없는 것으로 본다. 화면은 다시 찍게 하고,
 * 그 사진으로는 넘어갈 수 없다. 시작한 뒤에 바꾸면 시작할 때의 사진을 그대로 보여 준다.
 */
function isTakenByCurrentPhone(db: Database | Transaction): SQL | undefined {
  return or(
    ne(proctoringPhotos.kind, 'placement'),
    exists(
      db
        .select({ id: proctoringSessions.id })
        .from(proctoringSessions)
        .where(
          and(
            eq(proctoringSessions.id, proctoringPhotos.sessionId),
            isNotNull(proctoringSessions.startedAt),
          ),
        ),
    ),
    exists(
      db
        .select({ id: proctoringPhones.id })
        .from(proctoringPhones)
        .where(
          and(
            eq(proctoringPhones.sessionId, proctoringPhotos.sessionId),
            isNull(proctoringPhones.replacedAt),
            lte(proctoringPhones.createdAt, proctoringPhotos.uploadedAt),
          ),
        ),
    ),
  );
}

/** 종류마다 마지막에 올린 사진 */
async function findLatestPhotos(db: Database | Transaction, sessionId: string) {
  return await db
    .selectDistinctOn([proctoringPhotos.kind], photoColumns)
    .from(proctoringPhotos)
    .where(
      and(
        eq(proctoringPhotos.sessionId, sessionId),
        isNotNull(proctoringPhotos.uploadedAt),
        isTakenByCurrentPhone(db),
      ),
    )
    .orderBy(
      proctoringPhotos.kind,
      desc(proctoringPhotos.createdAt),
      desc(proctoringPhotos.id),
    );
}

type PhotoRow = Pick<
  typeof proctoringPhotos.$inferSelect,
  'checkStartedAt' | 'checkFailure' | 'foundObjects'
> & {
  readonly isExpired: boolean | null;
  readonly dismissedIndexes: readonly number[];
};

function isChecked({ kind }: { readonly kind: PhotoKind }): boolean {
  return CHECKED_KINDS.some((checked) => checked === kind);
}

function toCheck(photo: PhotoRow, aheadCount: number): PhotoCheck {
  return {
    status: getCheckStatus(photo),
    aheadCount,
    objects: foundObjectsSchema
      .parse(photo.foundObjects ?? [])
      .map((found, index) => ({
        ...found,
        isDismissed: photo.dismissedIndexes.includes(index),
      })),
  };
}

/** 트랜잭션이 끝날 때까지 감독을 시작하거나, 지우거나, 휴대폰을 바꾸지 못하게 한다. */
async function lockUnstartedSession(
  tx: Transaction,
  sessionId: string,
): Promise<void> {
  const [session] = await tx
    .select({ startedAt: proctoringSessions.startedAt, areFilesClosed })
    .from(proctoringSessions)
    .where(and(eq(proctoringSessions.id, sessionId), isNotExpired))
    .for('update');
  checkFilesOpen(session);
  if (session.startedAt !== null) {
    throw new ConflictException('시작한 뒤에는 사진을 바꿀 수 없습니다.');
  }
}

function isUploadedBy(
  tx: Transaction,
  device: Uploader['device'],
  tokenHash: string,
): SQL {
  if (device === 'computer') {
    return eq(proctoringSessions.accessTokenHash, tokenHash);
  }
  return exists(
    tx
      .select({ id: proctoringPhones.id })
      .from(proctoringPhones)
      .where(
        and(
          eq(proctoringPhones.sessionId, proctoringSessions.id),
          eq(proctoringPhones.accessTokenHash, tokenHash),
          isNull(proctoringPhones.replacedAt),
        ),
      ),
  );
}
