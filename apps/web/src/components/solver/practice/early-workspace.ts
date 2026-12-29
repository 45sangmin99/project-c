import { workspaceCreated, workspaceStatus } from '@project-c/contracts';
import { api } from './api';

/** 준비 화면을 나가도 바로 지우지 않는다. 곧바로 감독 없이 시작하면 만들던 환경을 이어 쓴다. */
const RELEASE_DELAY_MS = 10_000;

interface PendingRelease {
  readonly problemId: string;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly release: () => Promise<void>;
}
let pendingRelease: PendingRelease | null = null;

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
