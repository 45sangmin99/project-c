import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  computerPhotoKindSchema,
  phonePhotoKindSchema,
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
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  type SQL,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import type { Uploader } from '../proctoring.service.js';
import { RecordingStorage } from '../recording-storage.js';
import { hashAccessToken } from '../session-access.js';
import { isNotExpired } from '../session-state.js';

const KINDS_BY_DEVICE: Readonly<
  Record<Uploader['device'], readonly PhotoKind[]>
> = {
  computer: computerPhotoKindSchema.options,
  phone: phonePhotoKindSchema.options,
};

/** 시작하기 전에 찍은 사진. 같은 종류를 다시 찍으면 마지막 것만 남긴다. */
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
        return tx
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
      });
      if (confirmed.length === 0) {
        throw new ConflictException('더 받을 수 없는 사진입니다.');
      }
    }
    await this.deleteReplacedPhotos(sessionId, photo.kind);
  }

  /** 종류마다 마지막에 올린 사진. 지울 때가 지난 감독은 없는 것으로 본다. */
  async findPhotos(sessionId: string): Promise<ProctoringPhotos> {
    const [session] = await this.db
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(and(eq(proctoringSessions.id, sessionId), isNotExpired));
    return this.readPhotos(session);
  }

  /** 감독 기록과 같은 응시를 고른다. 같은 초대로 여러 번 시작했으면 마지막 것이다. */
  async findPhotosByInvite(inviteToken: string): Promise<ProctoringPhotos> {
    const [session] = await this.db
      .select({ id: proctoringSessions.id })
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
    session: { readonly id: string } | undefined,
  ): Promise<ProctoringPhotos> {
    if (!session) {
      throw new NotFoundException();
    }
    const photos = await this.db
      .selectDistinctOn([proctoringPhotos.kind], {
        id: proctoringPhotos.id,
        kind: proctoringPhotos.kind,
        createdAt: proctoringPhotos.createdAt,
      })
      .from(proctoringPhotos)
      .where(
        and(
          eq(proctoringPhotos.sessionId, session.id),
          isNotNull(proctoringPhotos.uploadedAt),
        ),
      )
      .orderBy(
        proctoringPhotos.kind,
        desc(proctoringPhotos.createdAt),
        desc(proctoringPhotos.id),
      );
    return {
      sessionId: session.id,
      photos: photos.map(({ id, kind, createdAt }) => ({
        id,
        kind,
        createdAt: createdAt.toISOString(),
      })),
    };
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

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** 트랜잭션이 끝날 때까지 감독을 시작하거나, 지우거나, 휴대폰을 바꾸지 못하게 한다. */
async function lockUnstartedSession(
  tx: Transaction,
  sessionId: string,
): Promise<void> {
  const [session] = await tx
    .select({ startedAt: proctoringSessions.startedAt })
    .from(proctoringSessions)
    .where(and(eq(proctoringSessions.id, sessionId), isNotExpired))
    .for('update');
  if (!session) {
    throw new NotFoundException();
  }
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

/** 감독의 폴더 아래에 둬서 감독을 지울 때 함께 지워지게 한다. */
function getPhotoKey(sessionId: string, photoId: string): string {
  return `proctoring/${sessionId}/photos/${photoId}`;
}
