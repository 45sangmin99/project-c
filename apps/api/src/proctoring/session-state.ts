import type { ProctoringMode, ProctoringSession } from '@project-c/contracts';
import { proctoringSessions } from '@project-c/database';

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

export function toSessionResponse(session: SessionState): ProctoringSession {
  return {
    id: session.id,
    mode: session.mode,
    startedAt: session.startedAt?.toISOString() ?? null,
    endedAt: session.endedAt?.toISOString() ?? null,
    serverTime: new Date().toISOString(),
  };
}
