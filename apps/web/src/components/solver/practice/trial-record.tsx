'use client';

import type { WorkspaceStatus } from '@project-c/contracts';
import { useState } from 'react';
import { z } from 'zod';
import { api, attemptPath, describe } from './api';
import { Button } from '../../ui/button';

interface TrialRecordProps {
  readonly attempt: WorkspaceStatus;
}

export function DeleteTrial({ attempt }: TrialRecordProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function remove() {
    if (
      busy ||
      !window.confirm(
        '이 체험 기록을 삭제할까요? 작업 파일, 대화, 활동 기록, 제출 답안과 분석 결과가 모두 삭제되며 복구할 수 없어요.',
      )
    )
      return;
    setBusy(true);
    try {
      await api(
        attemptPath(attempt.attemptId, true) + '/delete',
        z.object({ deleted: z.literal(true) }),
        { confirm: true },
      );
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('sphinx-trial');
        channel.postMessage(attempt.attemptId);
        channel.close();
      }
      location.replace('/problems/' + attempt.problemId);
    } catch (err) {
      setError(describe(err));
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="small" disabled={busy} onClick={() => void remove()}>
        {busy ? '삭제 중…' : '체험 기록 삭제'}
      </Button>
      {error && (
        <span role="alert" className="text-cell">
          {error}
        </span>
      )}
    </span>
  );
}

export function TrialRecord({ attempt }: TrialRecordProps) {
  const { trial, state } = attempt;
  if (!trial) return null;
  const expiry = trial.expiresAt ? new Date(trial.expiresAt) : null;
  const saved =
    expiry && state === 'AWAY'
      ? new Date(expiry.getTime() - trial.retentionHours * 3_600_000)
      : null;
  const returnBy =
    state === 'AWAY' && attempt.deadlineAt && expiry
      ? new Date(Math.min(expiry.getTime(), Date.parse(attempt.deadlineAt)))
      : expiry;
  const stage =
    state === 'AWAY'
      ? '이어 풀기'
      : trial.reviewed
        ? '결과 열람'
        : trial.analysisError
          ? '재시도'
          : '답안 작성';
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-cell">
      <div>
        <p>
          비회원 체험 · {attempt.attemptId.slice(0, 8)}
          {attempt.pinnedProblem && ` · ${attempt.pinnedProblem.number}판`}
        </p>
        {saved && <p>저장 {saved.toLocaleString('ko-KR')}</p>}
        {returnBy &&
          !trial.analysisPending &&
          (state === 'AWAY' || state === 'SUBMITTED') && (
            <p>
              {stage} 기한 {returnBy.toLocaleString('ko-KR')}
            </p>
          )}
      </div>
      <DeleteTrial attempt={attempt} />
    </div>
  );
}
