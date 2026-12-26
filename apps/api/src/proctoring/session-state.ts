import type { ProctoringMode, ProctoringSession } from '@project-c/contracts';
import { type Database, proctoringSessions } from '@project-c/database';
import { gt, type SQL, sql } from 'drizzle-orm';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface SessionState {
  readonly id: string;
  readonly mode: ProctoringMode;
  readonly startedAt: Date | null;
  readonly endedAt: Date | null;
}

export const sessionColumns = {
  id: proctoringSessions.id,
  mode: proctoringSessions.mode,
  startedAt: proctoringSessions.startedAt,
  endedAt: proctoringSessions.endedAt,
};

/** 보관 기간이 지났으면 아직 지우지 못했어도 권한을 주지 않는다. */
export const isNotExpired: SQL = gt(proctoringSessions.expiresAt, sql`now()`);

export function toSessionResponse(session: SessionState): ProctoringSession {
  return {
    id: session.id,
    mode: session.mode,
    startedAt: session.startedAt?.toISOString() ?? null,
    endedAt: session.endedAt?.toISOString() ?? null,
    serverTime: new Date().toISOString(),
  };
}
