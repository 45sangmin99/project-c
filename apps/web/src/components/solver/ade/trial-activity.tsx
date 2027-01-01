import { workspaceStatus } from '@project-c/contracts';
import { useEffect, useEffectEvent, useState } from 'react';
import { api, attemptPath, describe, formatTime } from '../practice/api';
import { trialWarning } from '../practice/event-trial';
import type { AdeWorkspaceProps } from './ade-workspace';
import { TextButton } from './buttons';
import { isDirty, type OpenFiles } from './open-files';
import type { FileActions } from './use-open-files';

/** 편집한 파일만 보낸다. 백업이나 조회로 활동 시각을 연장하지 않는다. */
export function useTrialAutosave(
  enabled: boolean,
  files: OpenFiles,
  actions: FileActions,
): void {
  const flush = useEffectEvent(() => {
    for (const file of Object.values(files)) {
      if (
        isDirty(file) &&
        !file.writing &&
        !file.reading &&
        !file.error &&
        file.outside === undefined
      ) {
        actions.save(file.path);
      }
    }
  });
  useEffect(() => {
    if (!enabled) return;
    // 계속 입력하는 동안에도 마지막 키 입력을 기다리지 않고 저장한다.
    const save = () => flush();
    const timer = setInterval(save, 1000);
    const hide = () => {
      if (document.hidden) flush();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', save, true);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', save, true);
    };
  }, [enabled]);
}

interface TrialIdleWarningProps extends Pick<
  AdeWorkspaceProps,
  'attempt' | 'adopt'
> {
  readonly now: number;
}

export function TrialIdleWarning({
  attempt,
  adopt,
  now,
}: TrialIdleWarningProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remaining = trialWarning(attempt.trial?.idleAt, now);
  if (remaining === null) return null;
  async function keepWorking() {
    setBusy(true);
    setError('');
    try {
      adopt(
        await api(
          attemptPath(attempt.attemptId, true) + '/continue',
          workspaceStatus,
          {},
        ),
      );
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-b border-(--ade-warn-line) bg-(--ade-side) px-4 py-2 text-(--ade-warn)">
      <span role="alert">
        {error ||
          '활동이 없어 잠시 후 저장하고 작업 공간을 닫아요. 풀이 시간은 계속 흘러요.'}
      </span>
      <span
        role="timer"
        aria-label="작업 저장까지 남은 시간"
        className="tabular-nums"
      >
        {formatTime(remaining)}
      </span>
      <TextButton
        look="solid"
        disabled={busy}
        onClick={() => void keepWorking()}
      >
        계속하기
      </TextButton>
    </div>
  );
}
