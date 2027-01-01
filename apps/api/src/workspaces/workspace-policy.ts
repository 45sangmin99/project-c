import { createHash } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import {
  WORKSPACE_LOGIN_MS,
  hasWorkspaceEvidence,
  type WorkspaceStatus,
} from '@project-c/contracts';
import type { workspaces, workspaceTasks } from '@project-c/database';

export type Attempt = typeof workspaces.$inferSelect;
export type Task = typeof workspaceTasks.$inferSelect;
export const minute = 60_000;
export const loginWindow = WORKSPACE_LOGIN_MS;
/** 미리 만든 환경이 풀이 화면을 열 때까지 기다리는 시간. 지나면 로그인하지 않은 응시처럼 정리한다. */
export const holdWindow = 15 * minute;
export const choiceWindow = 30_000;
export const disconnectWindow = 10 * minute;
export const trialIdleWindow = 15 * minute;
export const recoveryWindow = 5 * minute;
export const ticketLifetime = 30_000;

export function fail(code: string, message: string, status = 409): never {
  throw new HttpException({ code, message, retryable: status === 503 }, status);
}
export function hash(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}
export function expired(at: Date | null, now = Date.now()): boolean {
  return !!at && at.getTime() <= now;
}
export function elapsed(at: Date | null, now = Date.now()): number {
  return at ? Math.max(0, now - at.getTime()) : 0;
}
export function canConnect(w: Attempt): boolean {
  return (
    !w.endedAt && !!w.taskId && (w.state === 'READY' || w.state === 'RUNNING')
  );
}
/** 서버가 출제 유형을 확인한 뒤 발급한 웹 평가만 실행기 없이 처리한다. */
export function isBrowserAssessment(
  w: Pick<Attempt, 'provider' | 'taskId'>,
): boolean {
  return w.provider === 'assessment' && w.taskId === null;
}
export function isWorking(w: Attempt): boolean {
  return w.state === 'RUNNING' && !w.pausedAt && !expired(w.deadlineAt);
}
export function loginExpired(w: Attempt, now = Date.now()): boolean {
  return (
    !!w.prepareUntil &&
    w.prepareUntil.getTime() + (w.extended || w.startedAt ? 0 : choiceWindow) <=
      now
  );
}
/** 미리 만들어 두고 아직 풀이 화면을 열지 않았는지 */
export function isHeld(w: Attempt, now = Date.now()): boolean {
  return (
    !w.startedAt &&
    (w.state === 'QUEUED' || w.state === 'PREPARING' || w.state === 'READY') &&
    !!w.prepareUntil &&
    (w.state === 'QUEUED' || w.prepareUntil.getTime() > now + loginWindow)
  );
}
/** 환경이 준비됐을 때 언제까지 로그인할 수 있는지 */
export function loginUntil(w: Attempt, now = Date.now()): Date {
  return w.prepareUntil && isHeld(w, now)
    ? w.prepareUntil
    : new Date(now + loginWindow);
}
export function resumedDeadline(w: Attempt, now = Date.now()): Date | null {
  return w.deadlineAt
    ? new Date(w.deadlineAt.getTime() + elapsed(w.pausedAt, now))
    : null;
}
export function status(w: Attempt): WorkspaceStatus {
  return {
    attemptId: w.id,
    ...(w.guestId
      ? {
          trial: {
            expiresAt: w.trialExpiresAt?.toISOString() ?? null,
            idleAt:
              w.state === 'RUNNING' &&
              w.lastActivityAt &&
              !w.pausedAt &&
              !w.disconnectedAt &&
              w.deadlineAt &&
              w.lastActivityAt.getTime() + trialIdleWindow <
                w.deadlineAt.getTime()
                ? new Date(
                    w.lastActivityAt.getTime() + trialIdleWindow,
                  ).toISOString()
                : null,
            reviewed: !!w.trialReviewedAt,
            analysisPending:
              !!w.analysisInput && !w.analysisError && !w.trialReviewedAt,
            analysisError: w.analysisError,
            retentionHours: w.retentionHours,
          },
        }
      : {}),
    problemId: w.problemId,
    problemVersionId: w.problemVersionId,
    state: w.state,
    loginReady: w.loginReady,
    evidenceEnabled: hasWorkspaceEvidence(w.consentVersion),
    prepareUntil: w.prepareUntil?.toISOString() ?? null,
    extended: w.extended,
    serverTime: new Date().toISOString(),
    deadlineAt: w.deadlineAt?.toISOString() ?? null,
    pausedAt: w.pausedAt?.toISOString() ?? null,
    faultAt: w.faultAt?.toISOString() ?? null,
    provider: w.provider,
    model: w.model,
    submissionId: w.submissionId,
    fallbackAt: w.fallbackAt?.toISOString() ?? null,
    logsIncomplete: w.logsIncomplete,
    ...(w.reviewSeenAt ? { followUpPending: true } : {}),
    notice: w.notice,
    submissionLimit: w.submissionLimit,
    generation: w.generation,
  };
}
export function required<T>(value: T | undefined | null): T {
  return (
    value ??
    fail(
      'UNAVAILABLE',
      '작업 환경을 확인하고 있습니다. 잠시 후 다시 시도해 주세요.',
      503,
    )
  );
}
export function assertOwner<T>(value: T | undefined | null): T {
  return value ?? fail('FORBIDDEN', '본인 응시만 열 수 있습니다.', 403);
}
