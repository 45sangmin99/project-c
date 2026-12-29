'use client';
import { useEffect, useState } from 'react';
import {
  type WorkspaceStatus,
  workspaceConsentStatus,
} from '@project-c/contracts';
import { ProctoredPracticeLink } from '../../attempt/proctored-practice-link';
import { Button, ButtonLink } from '../../ui/button';
import { api, describe, latestSchema } from './api';

export function PracticeEntry({
  browserPractice = false,
  problemId,
  versionId,
  canProctor,
}: {
  readonly browserPractice?: boolean;
  readonly problemId: string;
  readonly versionId?: string;
  readonly canProctor: boolean;
}) {
  const [latest, setLatest] = useState<WorkspaceStatus | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    void api(
      '/latest/' + problemId,
      latestSchema,
      undefined,
      undefined,
      abort.signal,
    )
      .then((result) => setLatest(result.attempt))
      .catch(() => undefined);
    return () => abort.abort();
  }, [problemId]);
  const url = '/problems/' + problemId + '/solve';
  const submitted = latest?.state === 'SUBMITTED';
  const active =
    (!browserPractice || latest?.state === 'RUNNING') &&
    latest &&
    !['ABANDONED', 'INVALIDATED', 'SUBMITTED'].includes(latest.state);
  return (
    <>
      <ButtonLink
        href={
          active
            ? url + '?attempt=' + latest.attemptId
            : versionId && !browserPractice
              ? url + '?version=' + versionId
              : url
        }
        variant="primary"
        size="large"
        prefetch={false}
      >
        {active ? '이어 풀기' : submitted ? '다시 응시하기' : '응시하기'}
      </ButtonLink>
      {canProctor && (
        <ProctoredPracticeLink
          problemId={problemId}
          query={
            active
              ? { attempt: latest.attemptId }
              : versionId && !browserPractice
                ? { version: versionId }
                : undefined
          }
        />
      )}
      {active &&
        latest.pinnedProblem &&
        latest.problemVersionId !== versionId && (
          <p className="text-caption">
            진행 중인 {latest.pinnedProblem.number}판을 그대로 이어 풉니다.
          </p>
        )}
      {submitted && (
        <ButtonLink
          href={url + '?attempt=' + latest.attemptId}
          prefetch={false}
        >
          제출 파일 보기
        </ButtonLink>
      )}
    </>
  );
}

export function TrainingPreference() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api('/consent', workspaceConsentStatus)
      .then((choice) => {
        if (!choice.required) setEnabled(choice.training);
      })
      .catch(() => undefined);
  }, []);
  if (enabled === null) return null;
  async function revoke() {
    setBusy(true);
    try {
      await api('/consent/withdraw', workspaceConsentStatus, { confirm: true });
      setEnabled(false);
      setNotice(
        '동의를 철회했습니다. 보관 중인 학습 자료는 삭제 절차를 진행합니다.',
      );
    } catch (error) {
      setNotice(describe(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <p className="text-reading">
          개인 연습 기록의 파인튜닝 활용에{' '}
          {enabled ? '동의했습니다.' : '동의하지 않았습니다.'}
        </p>
        {enabled && (
          <Button disabled={busy} onClick={() => void revoke()}>
            학습 동의 철회
          </Button>
        )}
      </div>
      <p role="status" className="text-cell mt-2">
        {notice}
      </p>
    </div>
  );
}
