import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ProctoringFlagType } from '@project-c/contracts';
import {
  type Database,
  proctoringPhotos,
  proctoringSegments,
  proctoringSessions,
  proctoringStatuses,
  proctoringVerdicts,
} from '@project-c/database';
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { isInProgress, isSameOrEarlierAttempt } from './attempts.js';
import { RecordingStorage } from './recording-storage.js';
import { areFilesClosed, getSessionPrefix } from './session-files.js';
import { isNotExpired, type Transaction } from './session-state.js';

const BATCH_SIZE = 100;
const DIFFERENT_FACE: ProctoringFlagType = 'different-face';
/** 업로드 주소의 유효 기간보다 길게 잡아, 폐기하기 직전에 준 주소로 올라온 파일까지 지운다. */
const LATE_UPLOAD_MINUTES = 10;

const isPastLateUploads: SQL<boolean> = sql<boolean>`${proctoringSessions.filesDeletedAt} < now() - make_interval(mins => ${LATE_UPLOAD_MINUTES})`;

/**
 * 영상과 사진을 기록보다 먼저 폐기한다. 조각의 시간, 얼굴 수, 사건, 판단은 남긴다.
 * 얼굴을 비교한 결과는 본인 확인에만 쓰므로 영상과 함께 지운다. 그 뒤로 “다른 얼굴” 장면은 나오지 않는다.
 */
@Injectable()
export class FileRetentionService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: RecordingStorage,
  ) {}

  /**
   * 담당자가 검토를 마치면 보관 기간을 기다리지 않고 폐기한다. 그 지원자의 파일이 남지 않도록 같은 초대로 먼저 시작한
   * 응시와, 그 전에 준비만 한 감독의 사진까지 지운다. 새로 시작한 응시가 있으므로 앞선 응시는 끝내지 않았어도 지운다.
   * 여러 번 불러도 된다.
   * 파일을 지우지 못하면 실패로 응답한다. 이미 폐기하기로 적었으므로 정리 작업이 다시 지운다.
   */
  async completeReview(sessionId: string): Promise<void> {
    const { attemptIds, preparationIds } = await this.closeAttempts(sessionId);
    const [attempts, preparations] = await Promise.all([
      this.deleteFolders(attemptIds),
      this.deleteFolders(preparationIds),
    ]);
    await this.recordDeletion(attempts.deletedIds);
    throwIfFailed([...attempts.failures, ...preparations.failures]);
  }

  /** 폐기하기로 적고, 파일을 지울 감독을 돌려준다. */
  private closeAttempts(
    sessionId: string,
  ): Promise<{ attemptIds: string[]; preparationIds: string[] }> {
    return this.db.transaction(async (tx) => {
      const [session] = await tx
        .select({
          mode: proctoringSessions.mode,
          inviteToken: proctoringSessions.inviteToken,
          startedAt: proctoringSessions.startedAt,
        })
        .from(proctoringSessions)
        .where(and(eq(proctoringSessions.id, sessionId), isNotExpired));
      if (!session) {
        throw new NotFoundException();
      }
      const { mode, inviteToken, startedAt } = session;
      if (mode === 'practice' || inviteToken === null) {
        throw new ForbiddenException('연습 기록은 검토하지 않습니다.');
      }
      if (startedAt === null) {
        throw new ConflictException('시작하지 않은 감독입니다.');
      }
      // 조각을 받는 요청도 이 행을 잠근다. 잠근 다음에 새 쿼리로 봐야 기다리는 동안 온 조각이 보인다.
      const attempts = await tx
        .select({ id: proctoringSessions.id })
        .from(proctoringSessions)
        .where(
          and(
            isSameOrEarlierAttempt({ id: sessionId, inviteToken, startedAt }),
            isNull(proctoringSessions.filesDeletedAt),
          ),
        )
        .orderBy(asc(proctoringSessions.id))
        .for('update');
      const attemptIds = attempts.map(({ id }) => id);
      const isOpen = and(
        inArray(proctoringSessions.id, attemptIds),
        isNull(proctoringSessions.filesDiscardReason),
      );
      const active = await tx
        .select({ id: proctoringSessions.id })
        .from(proctoringSessions)
        .where(and(eq(proctoringSessions.id, sessionId), isOpen, isInProgress));
      if (active.length > 0) {
        throw new ConflictException('아직 응시가 끝나지 않았습니다.');
      }
      await tx
        .update(proctoringSessions)
        .set({ filesDiscardReason: 'reviewed' })
        .where(isOpen);
      // 만료시키면 더 시작하거나 올릴 수 없고, 정리 작업이 늦게 온 파일과 행까지 지운다.
      const preparations = await tx
        .update(proctoringSessions)
        .set({ expiresAt: sql`now() - interval '1 minute'` })
        .where(
          and(
            eq(proctoringSessions.inviteToken, inviteToken),
            isNull(proctoringSessions.startedAt),
            lt(proctoringSessions.createdAt, startedAt),
          ),
        )
        .returning({ id: proctoringSessions.id });
      return { attemptIds, preparationIds: preparations.map(({ id }) => id) };
    });
  }

  /**
   * 보관 기간이 지난 영상과 사진을 폐기한다. 전에 지우지 못한 것과, 폐기한 뒤 늦게 올라온 것도 다시 지운다.
   * 새로 폐기한 감독의 수를 돌려준다.
   */
  async discardFiles(): Promise<number> {
    await this.db
      .update(proctoringSessions)
      .set({ filesDiscardReason: 'expired' })
      .where(
        and(
          isNull(proctoringSessions.filesDiscardReason),
          areFilesClosed,
          isNotExpired,
        ),
      );
    let discardedCount = 0;
    const failures: unknown[] = [];
    let lastId: string | undefined;
    while (true) {
      const pending = await this.findPending(lastId);
      if (pending.length === 0) {
        break;
      }
      const { deletedIds, failures: failed } = await this.deleteFolders(
        pending.map(({ id }) => id),
      );
      await this.recordDeletion(deletedIds);
      discardedCount += pending.filter(
        ({ id, isFirst }) => isFirst && deletedIds.includes(id),
      ).length;
      failures.push(...failed);
      // 지우지 못한 감독이 뒤의 감독을 막지 않게 ID의 순서로 넘어간다.
      lastId = pending.at(-1)?.id;
    }
    throwIfFailed(failures);
    return discardedCount;
  }

  private findPending(
    lastId: string | undefined,
  ): Promise<{ id: string; isFirst: boolean }[]> {
    return this.db
      .select({
        id: proctoringSessions.id,
        isFirst: sql<boolean>`${proctoringSessions.filesDeletedAt} is null`,
      })
      .from(proctoringSessions)
      .where(
        and(
          isNotNull(proctoringSessions.filesDiscardReason),
          isNull(proctoringSessions.filesSweptAt),
          or(isNull(proctoringSessions.filesDeletedAt), isPastLateUploads),
          isNotExpired,
          lastId === undefined ? undefined : gt(proctoringSessions.id, lastId),
        ),
      )
      .orderBy(asc(proctoringSessions.id))
      .limit(BATCH_SIZE);
  }

  /** 하나를 지우지 못해도 나머지는 지운다. */
  private async deleteFolders(
    sessionIds: readonly string[],
  ): Promise<{ deletedIds: string[]; failures: unknown[] }> {
    const results = await Promise.allSettled(
      sessionIds.map(async (id) => {
        await this.storage.deleteFolder(getSessionPrefix(id));
        return id;
      }),
    );
    return {
      deletedIds: results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      ),
      failures: results.flatMap((result) =>
        result.status === 'rejected' ? [result.reason] : [],
      ),
    };
  }

  /** 파일을 다 지운 다음에 부른다. 처음 지운 시각은 다시 지워도 바꾸지 않는다. */
  private async recordDeletion(sessionIds: readonly string[]): Promise<void> {
    if (sessionIds.length === 0) {
      return;
    }
    await this.db.transaction(async (tx) => {
      await deleteFaceMatches(tx, sessionIds);
      await tx
        .update(proctoringSessions)
        .set({
          filesDeletedAt: sql`coalesce(${proctoringSessions.filesDeletedAt}, now())`,
          filesSweptAt: sql`case when ${isPastLateUploads} then now() end`,
        })
        .where(inArray(proctoringSessions.id, [...sessionIds]));
    });
  }
}

/** 얼굴을 비교한 값과, 그 값으로 만든 장면의 판단을 지운다. */
async function deleteFaceMatches(
  tx: Transaction,
  sessionIds: readonly string[],
): Promise<void> {
  const ids = [...sessionIds];
  await tx
    .update(proctoringSegments)
    .set({ faceSimilarity: null })
    .where(
      and(
        inArray(proctoringSegments.sessionId, ids),
        isNotNull(proctoringSegments.faceSimilarity),
      ),
    );
  await tx
    .update(proctoringPhotos)
    .set({ faceMatch: null })
    .where(
      and(
        inArray(proctoringPhotos.sessionId, ids),
        isNotNull(proctoringPhotos.faceMatch),
      ),
    );
  await tx
    .delete(proctoringVerdicts)
    .where(
      and(
        inArray(proctoringVerdicts.sessionId, ids),
        like(proctoringVerdicts.flagKey, `${DIFFERENT_FACE}:%`),
      ),
    );
  // 현황판의 요약에도 남지 않게 하고, 다음에 볼 때 장면을 다시 세게 한다.
  await tx
    .update(proctoringStatuses)
    .set({
      factsVersion: sql`${proctoringStatuses.factsVersion} + 1`,
      lastFlag: sql`case when ${proctoringStatuses.lastFlag} ->> 'type' = ${DIFFERENT_FACE} then null else ${proctoringStatuses.lastFlag} end`,
      unjudgedScenes: null,
    })
    .where(inArray(proctoringStatuses.sessionId, ids));
}

function throwIfFailed(failures: readonly unknown[]): void {
  if (failures.length > 0) {
    throw new Error('폐기할 영상과 사진을 일부 지우지 못했습니다.', {
      cause: failures[0],
    });
  }
}
