import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Database, proctoringSessions } from '@project-c/database';
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { RecordingStorage } from './recording-storage.js';
import { areFilesClosed, getSessionPrefix } from './session-files.js';
import { isNotExpired } from './session-state.js';

const BATCH_SIZE = 100;
/** 업로드 주소의 유효 기간보다 길게 잡아, 폐기하기 직전에 준 주소로 올라온 파일까지 지운다. */
const LATE_UPLOAD_MINUTES = 10;

const isPastLateUploads: SQL<boolean> = sql<boolean>`${proctoringSessions.filesDeletedAt} < now() - make_interval(mins => ${LATE_UPLOAD_MINUTES})`;

/** 영상과 사진을 기록보다 먼저 폐기한다. 조각의 시간, 얼굴 수, 사건, 판단은 남긴다. */
@Injectable()
export class FileRetentionService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: RecordingStorage,
  ) {}

  /**
   * 담당자가 검토를 마치면 보관 기간을 기다리지 않고 폐기한다. 여러 번 불러도 된다.
   * 파일을 지우지 못하면 실패로 응답한다. 이미 폐기하기로 적었으므로 정리 작업이 다시 지운다.
   */
  async completeReview(sessionId: string): Promise<void> {
    const [session] = await this.db
      .select({
        mode: proctoringSessions.mode,
        endedAt: proctoringSessions.endedAt,
        filesDiscardReason: proctoringSessions.filesDiscardReason,
        filesDeletedAt: proctoringSessions.filesDeletedAt,
      })
      .from(proctoringSessions)
      .where(and(eq(proctoringSessions.id, sessionId), isNotExpired));
    if (!session) {
      throw new NotFoundException();
    }
    if (session.mode === 'practice') {
      throw new ForbiddenException('연습 기록은 검토하지 않습니다.');
    }
    if (session.filesDeletedAt !== null) {
      return;
    }
    if (session.filesDiscardReason === null) {
      // 모드는 바뀌지 않고 끝난 응시는 다시 시작하지 않으므로, 읽은 값으로 판단해도 된다.
      if (session.endedAt === null) {
        throw new ConflictException('아직 응시가 끝나지 않았습니다.');
      }
      await this.db
        .update(proctoringSessions)
        .set({ filesDiscardReason: 'reviewed' })
        .where(
          and(
            eq(proctoringSessions.id, sessionId),
            isNull(proctoringSessions.filesDiscardReason),
          ),
        );
    }
    await this.storage.deleteFolder(getSessionPrefix(sessionId));
    await this.recordDeletion([sessionId]);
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
    let failure: PromiseRejectedResult | undefined;
    let lastId: string | undefined;
    while (true) {
      const pending = await this.findPending(lastId);
      if (pending.length === 0) {
        break;
      }
      const results = await Promise.allSettled(
        pending.map(async (session) => {
          await this.storage.deleteFolder(getSessionPrefix(session.id));
          return session;
        }),
      );
      const deleted = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      );
      await this.recordDeletion(deleted.map(({ id }) => id));
      discardedCount += deleted.filter(({ isFirst }) => isFirst).length;
      failure ??= results.find((result) => result.status === 'rejected');
      // 지우지 못한 감독이 뒤의 감독을 막지 않게 ID의 순서로 넘어간다.
      lastId = pending.at(-1)?.id;
    }
    if (failure) {
      throw new Error('폐기할 영상과 사진을 일부 지우지 못했습니다.', {
        cause: failure.reason,
      });
    }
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

  /** 파일을 다 지운 다음에 부른다. 처음 지운 시각은 다시 지워도 바꾸지 않는다. */
  private async recordDeletion(sessionIds: readonly string[]): Promise<void> {
    if (sessionIds.length === 0) {
      return;
    }
    await this.db
      .update(proctoringSessions)
      .set({
        filesDeletedAt: sql`coalesce(${proctoringSessions.filesDeletedAt}, now())`,
        filesSweptAt: sql`case when ${isPastLateUploads} then now() end`,
      })
      .where(inArray(proctoringSessions.id, [...sessionIds]));
  }
}
