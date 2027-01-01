import {
  workspaceConsentVersion,
  workspaceStatus,
  type TrialInfo,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { z } from 'zod';
import { api, attemptPath, TrialAccessDenied } from './api';

export function trialHref(
  problemId: string,
  id: string,
  page: 'solve' | 'review' = 'solve',
): string {
  return `/problems/${problemId}/${page}?trial=${id}`;
}

export function canStartTrial(info: TrialInfo, versionId?: string): boolean {
  return (
    info.available &&
    !!info.problemVersionId &&
    !info.activeProblemId &&
    (!versionId || versionId === info.problemVersionId)
  );
}

export function trialLabel({
  state,
  trial,
}: Pick<WorkspaceStatus, 'state' | 'trial'>): string {
  if (state === 'SUBMITTED') {
    if (trial?.reviewed) return '분석 결과 보기';
    return trial?.analysisPending ? '분석 진행 상황 보기' : '답안 작성하기';
  }
  if (state === 'SAVING') return '저장 상태 확인하기';
  if (state === 'SUBMITTING') return '제출 상태 확인하기';
  if (['ABANDONED', 'INVALIDATED', 'INCOMPLETE'].includes(state))
    return '종료 기록 보기';
  return '이어서 풀기';
}

export function trialWarning(
  idleAt: string | null | undefined,
  serverNow: number,
): number | null {
  if (!idleAt) return null;
  const remaining = Date.parse(idleAt) - serverNow;
  return remaining <= 5 * 60_000 ? Math.max(0, remaining) : null;
}

export async function startTrial(
  problemId: string,
  problemVersionId: string,
  key: string,
): Promise<WorkspaceStatus> {
  // 두 탭이 동시에 첫 쿠키를 발급받아 서로의 소유권을 덮지 않게 한다.
  const create = async () => {
    await api('/trial/session', z.object({ ready: z.literal(true) }), {});
    return api(
      '/trial',
      workspaceStatus,
      {
        problemId,
        problemVersionId,
        consent: {
          version: workspaceConsentVersion,
          required: true,
          training: false,
        },
      },
      key,
    );
  };
  return navigator.locks
    ? navigator.locks.request('sphinx-trial-start', create)
    : create();
}

export async function loadTrial(
  problemId: string,
  id: string,
  signal?: AbortSignal,
): Promise<WorkspaceStatus> {
  const attempt = await api(
    attemptPath(id, true),
    workspaceStatus,
    undefined,
    undefined,
    signal,
  );
  if (
    !attempt.trial ||
    attempt.attemptId !== id ||
    attempt.problemId !== problemId
  ) {
    throw new TrialAccessDenied(
      'DENIED',
      '이 브라우저에서 체험 기록을 열 수 없어요.',
    );
  }
  return attempt;
}
