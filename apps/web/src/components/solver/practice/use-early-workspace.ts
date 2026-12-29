import { workspaceStatus, type WorkspaceStatus } from '@project-c/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, describe } from './api';
import { createEarly, scheduleRelease } from './early-workspace';

const PREPARING_CHECK_MS = 3000;
const READY_CHECK_MS = 15_000;
interface EarlyWorkspaceInput {
  readonly problemId: string;
  readonly versionId: string | undefined;
  readonly isEnabled: boolean;
}

interface EarlyWorkspace {
  /** 준비 화면에 보여 줄 상태. 미리 만들지 않으면 null이다. */
  readonly message: string | null;
  /** 풀이 화면으로 넘어가기 직전에 부른다. 준비 화면을 나가도 지우지 않는다. */
  readonly keep: () => void;
}

/** 감독을 준비하는 동안 가상 환경을 미리 만든다. 만들지 못해도 풀이 화면이 다시 만들므로 준비를 막지 않는다. */
export function useEarlyWorkspace({
  problemId,
  versionId,
  isEnabled,
}: EarlyWorkspaceInput): EarlyWorkspace {
  const [message, setMessage] = useState<string | null>(null);
  const isKept = useRef(false);

  useEffect(() => {
    if (!isEnabled) {
      return;
    }
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setMessage(describePhase('PREPARING'));
    const created = createEarly(problemId, versionId);

    async function check(id: string): Promise<void> {
      let delay = PREPARING_CHECK_MS;
      try {
        const result = await api(
          '/' + id,
          workspaceStatus,
          undefined,
          undefined,
          abort.signal,
        );
        if (abort.signal.aborted) {
          return;
        }
        if (result.problemId !== problemId) {
          setMessage(
            '진행 중인 다른 연습이 있어 미리 준비하지 못했어요. 먼저 그 연습을 마쳐 주세요.',
          );
          return;
        }
        setMessage(describePhase(result.state));
        if (result.state === 'READY') {
          delay = READY_CHECK_MS;
        } else if (result.state !== 'PREPARING') {
          return;
        }
      } catch {
        // 잠깐 끊긴 것일 수 있으므로 다시 묻는다.
      }
      if (!abort.signal.aborted) {
        timer = setTimeout(() => void check(id), delay);
      }
    }

    created.then(check).catch((error: unknown) => {
      if (!abort.signal.aborted) {
        setMessage(describe(error));
      }
    });

    return () => {
      abort.abort();
      clearTimeout(timer);
      if (!isKept.current) {
        scheduleRelease(problemId, created);
      }
    };
  }, [problemId, versionId, isEnabled]);

  const keep = useCallback(() => {
    isKept.current = true;
  }, []);
  return { message, keep };
}

function describePhase(state: WorkspaceStatus['state']): string {
  if (state === 'PREPARING') {
    return '준비하는 동안 미리 만들고 있어요. 처음에는 약 1분이 걸립니다.';
  }
  return state === 'READY'
    ? '준비됐어요. 시작하기를 누르면 바로 열립니다.'
    : '시작하기를 누르면 이어서 준비합니다.';
}
