import { workspaceStatus } from '@project-c/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, describe } from './api';
import {
  createEarly,
  scheduleRelease,
  workspaceProgress,
  type WorkspaceProgress,
} from './early-workspace';

const PREPARING_CHECK_MS = 3000;
const READY_CHECK_MS = 15_000;
interface EarlyWorkspaceInput {
  readonly problemId: string;
  readonly versionId: string | undefined;
  readonly isEnabled: boolean;
  readonly existingId?: string;
}

interface EarlyWorkspace {
  readonly progress: WorkspaceProgress;
  readonly message: string | null;
  readonly retry: () => void;
  /** 풀이 화면이 인계받은 환경은 준비 화면을 나가도 지우지 않는다. */
  readonly keep: () => void;
}

const PREPARING: WorkspaceProgress = {
  phase: 'preparing',
  message: '작업 공간을 준비하고 있어요. 보통 25초쯤 걸립니다.',
};

/** 안내를 읽는 동안 할당 상태를 확인한다. 기존 응시는 새로 만들거나 정리하지 않는다. */
export function useEarlyWorkspace({
  problemId,
  versionId,
  isEnabled,
  existingId,
}: EarlyWorkspaceInput): EarlyWorkspace {
  const [progress, setProgress] = useState<WorkspaceProgress>(PREPARING);
  const isKept = useRef(false);
  const retryAction = useRef<() => void>(() => {});

  useEffect(() => {
    if (!isEnabled && !existingId) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let created: Promise<string> | undefined;
    isKept.current = false;
    setProgress(PREPARING);

    function failed(error: unknown, retry: () => void): void {
      if (abort.signal.aborted) return;
      setProgress({ phase: 'failed', message: describe(error) });
      retryAction.current = retry;
    }

    async function check(id: string, resume = false): Promise<void> {
      if (abort.signal.aborted) return;
      try {
        const result = await api(
          '/' + id + (resume ? '/resume' : ''),
          workspaceStatus,
          resume ? {} : undefined,
          undefined,
          AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
        );
        if (abort.signal.aborted) return;
        const next = workspaceProgress(problemId, id, result);
        setProgress(next);
        if (next.phase === 'paused' || next.phase === 'failed') {
          retryAction.current = () => void check(id, next.phase === 'paused');
          return;
        }
        const delay =
          next.phase === 'ready' ? READY_CHECK_MS : PREPARING_CHECK_MS;
        timer = setTimeout(() => void check(id), delay);
      } catch (error) {
        failed(error, () => void check(id));
      }
    }

    function create(): void {
      created = createEarly(problemId, versionId);
      created
        .then((id) => check(id))
        .catch((error: unknown) => failed(error, create));
    }
    if (existingId) void check(existingId);
    else create();

    return () => {
      abort.abort();
      retryAction.current = () => {};
      clearTimeout(timer);
      if (!isKept.current && created) scheduleRelease(problemId, created);
    };
  }, [problemId, versionId, isEnabled, existingId]);

  const keep = useCallback(() => {
    isKept.current = true;
  }, []);
  const retry = useCallback(() => {
    setProgress(PREPARING);
    const run = retryAction.current;
    retryAction.current = () => {};
    run();
  }, []);
  return {
    progress,
    message: isEnabled || existingId ? progress.message : null,
    retry,
    keep,
  };
}
