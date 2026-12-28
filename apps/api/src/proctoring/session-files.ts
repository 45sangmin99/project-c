import { GoneException, NotFoundException } from '@nestjs/common';
import type { FilesDiscardReason, ProctoringFiles } from '@project-c/contracts';
import { type Database, proctoringSessions } from '@project-c/database';
import { eq, type SQL, sql } from 'drizzle-orm';
import type { Transaction } from './session-state.js';

// 영상과 사진은 기록보다 먼저 폐기한다. 폐기는 세 단계다.
// 1. 이유를 적는다. 이때부터 업로드와 재생을 막는다.
// 2. 폴더를 지우고 지운 시각을 적는다. 실패하면 정리 작업이 다시 한다.
// 3. 이미 준 업로드 주소를 더 쓸 수 없게 되면, 그사이에 올라온 파일을 한 번 더 지운다.

/** 폐기하기로 했거나 보관 기간이 지났으면, 아직 지우지 못했어도 받거나 보여 주지 않는다. */
export const areFilesClosed: SQL<boolean> = sql<boolean>`(${proctoringSessions.filesDiscardReason} is not null or coalesce(${proctoringSessions.filesExpireAt} <= now(), false))`;

export const filesColumns = {
  expiresAt: proctoringSessions.expiresAt,
  filesExpireAt: proctoringSessions.filesExpireAt,
  filesDiscardReason: proctoringSessions.filesDiscardReason,
  filesDeletedAt: proctoringSessions.filesDeletedAt,
  areFilesClosed,
};

interface FilesRow {
  readonly expiresAt: Date;
  readonly filesExpireAt: Date | null;
  readonly filesDiscardReason: FilesDiscardReason | null;
  readonly filesDeletedAt: Date | null;
  readonly areFilesClosed: boolean;
}

export function toFilesResponse(row: FilesRow): ProctoringFiles {
  if (!row.areFilesClosed) {
    return {
      status: 'kept',
      expiresAt: (row.filesExpireAt ?? row.expiresAt).toISOString(),
    };
  }
  // 기간은 지났지만 정리 작업이 아직 이유를 적지 않았을 수 있다.
  const reason = row.filesDiscardReason ?? 'expired';
  return row.filesDeletedAt === null
    ? { status: 'deleting', reason }
    : {
        status: 'deleted',
        reason,
        deletedAt: row.filesDeletedAt.toISOString(),
      };
}

/** 폐기했으면 410으로 알린다. 브라우저는 다시 보내지 않고 남은 조각을 지운다. */
export function checkFilesOpen(
  session: { readonly areFilesClosed: boolean } | undefined,
): void {
  if (!session) {
    throw new NotFoundException();
  }
  if (session.areFilesClosed) {
    throw new GoneException('영상과 사진을 폐기한 감독입니다.');
  }
}

export async function assertFilesOpen(
  db: Database,
  sessionId: string,
): Promise<void> {
  const [session] = await db
    .select({ areFilesClosed })
    .from(proctoringSessions)
    .where(eq(proctoringSessions.id, sessionId));
  checkFilesOpen(session);
}

/**
 * 트랜잭션이 끝날 때까지 폐기를 시작하지 못하게 한다. 폐기가 먼저 시작했으면 기다렸다가 거절한다.
 * 조각끼리는 서로 기다리지 않는다.
 */
export async function lockOpenFiles(
  tx: Transaction,
  sessionId: string,
): Promise<void> {
  const [session] = await tx
    .select({ areFilesClosed })
    .from(proctoringSessions)
    .where(eq(proctoringSessions.id, sessionId))
    .for('share');
  checkFilesOpen(session);
}

/** 조각과 사진을 모두 이 폴더에 둬서 한꺼번에 지울 수 있게 한다. */
export function getSessionPrefix(sessionId: string): string {
  return `proctoring/${sessionId}/`;
}
