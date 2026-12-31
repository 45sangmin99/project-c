import {
  workspaceCreated,
  workspaceStatus,
  type WorkspaceStatus,
  type WorkspacePreparing,
} from '@project-c/contracts';
import { api } from './api';

/** 준비 화면을 나가도 바로 지우지 않는다. 곧바로 감독 없이 시작하면 만들던 환경을 이어 쓴다. */
const RELEASE_DELAY_MS = 10_000;

interface PendingRelease {
  readonly problemId: string;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly release: () => Promise<void>;
}
let pendingRelease: PendingRelease | null = null;

export type WorkspaceProgress =
  | {
      readonly phase: 'ready';
      readonly attemptId: string;
      readonly message: string;
    }
  | {
      readonly phase: 'preparing';
      readonly stage?: WorkspacePreparing['stage'];
      readonly message: string;
    }
  | { readonly phase: 'failed' | 'paused'; readonly message: string };

/** 노드 배정 대기는 기존 간격을 유지하고, 입장이 가까워지면 더 자주 확인한다. */
export function preparationCheckMs(progress: WorkspaceProgress): number {
  if (progress.phase === 'ready') return 15000;
  if (progress.phase === 'preparing') {
    if (progress.stage === 'connecting') return 500;
    if (progress.stage === 'downloading') return 1000;
  }
  return 3000;
}

/** 현재 문제와 응시가 모두 일치하고 바로 입장할 수 있을 때만 ID를 넘긴다. */
export function workspaceProgress(
  problemId: string,
  attemptId: string,
  status: Pick<
    WorkspaceStatus,
    | 'problemId'
    | 'attemptId'
    | 'state'
    | 'notice'
    | 'queuePosition'
    | 'preparing'
  >,
): WorkspaceProgress {
  if (status.problemId !== problemId || status.attemptId !== attemptId) {
    return {
      phase: 'failed',
      message: '진행 중인 다른 응시가 있어요. 해당 응시를 먼저 마쳐 주세요.',
    };
  }
  switch (status.state) {
    case 'READY':
    case 'RUNNING':
      return { phase: 'ready', attemptId, message: '작업 공간이 준비됐어요.' };
    case 'QUEUED':
      return {
        phase: 'preparing',
        message: status.queuePosition
          ? '작업 공간 배정 대기 중 · ' + status.queuePosition + '번째'
          : '작업 공간 배정을 기다리고 있어요.',
      };
    case 'PREPARING':
    case 'SAVING':
    case 'RECOVERING':
      return {
        phase: 'preparing',
        stage:
          status.preparing?.stage ??
          (status.state === 'PREPARING' ? 'placing' : undefined),
        message: status.notice || '작업 공간을 준비하고 있어요.',
      };
    case 'AWAY':
      return { phase: 'paused', message: '보관된 작업을 다시 준비해 주세요.' };
    default:
      return {
        phase: 'failed',
        message:
          status.notice ||
          '이 응시의 작업 공간을 열 수 없습니다. 문제 상세에서 응시 기록을 확인해 주세요.',
      };
  }
}

/** 안내가 있는 문제는 최초 소개 시점부터, 나머지는 기록 동의 후부터 미리 준비한다. */
export function shouldPrepareEarly({
  hasConsented,
  isResuming,
  hasGuide,
  hasOpenedGuide,
}: {
  readonly hasConsented: boolean;
  readonly isResuming: boolean | undefined;
  readonly hasGuide: boolean;
  readonly hasOpenedGuide: boolean;
}): boolean {
  return hasConsented && isResuming === false && (!hasGuide || hasOpenedGuide);
}

/** 풀이 화면을 열 때까지 로그인 시간을 재지 않는 환경을 만든다. 이미 있으면 서버가 그것을 돌려준다. */
export async function createEarly(
  problemId: string,
  versionId: string | undefined,
): Promise<string> {
  const pending = pendingRelease;
  if (pending) {
    clearTimeout(pending.timer);
    pendingRelease = null;
    // 다른 문제를 준비하다 왔으면 그 환경을 먼저 지워야 새로 만들 수 있다.
    if (pending.problemId !== problemId) {
      await pending.release();
    }
  }
  const { attemptId } = await api(
    '',
    workspaceCreated,
    { problemId, problemVersionId: versionId, hold: true },
    crypto.randomUUID(),
    AbortSignal.timeout(15000),
  );
  return attemptId;
}

/** 풀지 않고 준비 화면을 나갔을 때 부른다. */
export function scheduleRelease(
  problemId: string,
  created: Promise<string>,
): void {
  // 서버는 아직 풀이 화면을 열지 않은 환경만 지운다. 지우지 못해도 15분이 지나면 서버가 정리한다.
  async function release(): Promise<void> {
    try {
      const id = await created;
      const latest = await api('/' + id, workspaceStatus);
      if (latest.problemId === problemId) {
        await api('/' + id + '/release', workspaceStatus, {});
      }
    } catch {
      // 만들지 못했거나 연결이 끊겼다.
    }
  }
  const timer = setTimeout(() => {
    pendingRelease = null;
    void release();
  }, RELEASE_DELAY_MS);
  pendingRelease = { problemId, timer, release };
}
