import {
  workspaceCreated,
  workspaceStatus,
  type WorkspaceStatus,
  type WorkspaceSubmit,
} from '@project-c/contracts';
import { useRef, useState } from 'react';
import { finishPractice } from '../../proctoring/proctoring-session';
import { api, attemptPath, describe, PracticeFailure } from '../practice/api';

export type SubmitResult =
  | { readonly type: 'submitted' }
  | {
      /** 응시자가 한 번 더 확인하면 choice로 다시 보낸다. */
      readonly type: 'confirm';
      readonly message: string;
      readonly choice: WorkspaceSubmit;
    }
  | { readonly type: 'oversize' }
  | { readonly type: 'failed' };

export interface AttemptActions {
  readonly isBusy: boolean;
  readonly leave: () => Promise<void>;
  readonly abandon: () => Promise<void>;
  readonly submit: (choice: WorkspaceSubmit) => Promise<SubmitResult>;
}

export function useAttemptActions(
  attempt: WorkspaceStatus,
  adopt: (next: WorkspaceStatus) => void,
  notify: (text: string) => void,
): AttemptActions {
  const [isBusy, setIsBusy] = useState(false);
  const base = attemptPath(attempt.attemptId, !!attempt.trial);
  // 응답을 받지 못해 다시 보내도 같은 제출로 처리되게 한다.
  const sent = useRef<{ key: string; body: string } | null>(null);

  async function change(name: 'leave' | 'abandon', body: unknown) {
    if (isBusy) {
      return;
    }
    setIsBusy(true);
    notify('');
    try {
      adopt(await api(base + '/' + name, workspaceStatus, body));
      // 임시로 나가면 화면은 그대로여도 풀지 않으므로 카메라를 끈다.
      if (name === 'leave' && !attempt.trial) {
        finishPractice(attempt.problemId).catch(reportError);
      }
    } catch (error) {
      notify(describe(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function submit(choice: WorkspaceSubmit): Promise<SubmitResult> {
    const body = JSON.stringify(choice);
    if (sent.current?.body !== body) {
      sent.current = { key: crypto.randomUUID(), body };
    }
    setIsBusy(true);
    try {
      await api(base + '/submit', workspaceCreated, choice, sent.current.key);
      adopt(await api(base, workspaceStatus));
      return { type: 'submitted' };
    } catch (error) {
      const code = error instanceof PracticeFailure ? error.code : '';
      if (code === 'BUSY' || code === 'README') {
        return {
          type: 'confirm',
          message: describe(error),
          choice: {
            ...choice,
            ...(code === 'BUSY'
              ? { stopActiveRun: true }
              : { confirmWarnings: true }),
          },
        };
      }
      if (code === 'OVERSIZE') {
        return { type: 'oversize' };
      }
      notify(describe(error));
      return { type: 'failed' };
    } finally {
      setIsBusy(false);
    }
  }

  return {
    isBusy,
    leave: () => change('leave', {}),
    abandon: () => change('abandon', { confirm: true }),
    submit,
  };
}
