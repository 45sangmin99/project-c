'use client';
import { useHistory, attemptHref, submittedDay } from './use-history';
import { useEffect, useState } from 'react';
import {
  type WorkspaceStatus,
  workspaceConsentStatus,
} from '@project-c/contracts';
import { ProctoredPracticeLink } from '../../attempt/proctored-practice-link';
import { Button, ButtonLink } from '../../ui/button';
import { api, describe, latestSchema } from './api';
import { freePracticeHref, practiceStudio } from './practice-surface';

export function PracticeEntry({
  problemId,
  versionId,
  canProctor,
}: {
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
  const preview = practiceStudio(problemId);
  const { rows } = useHistory(true);
  const submissions = rows?.filter((row) => row.problemId === problemId) ?? [];
  const submitted = latest?.state === 'SUBMITTED' || submissions.length > 0;
  const active =
    latest &&
    !['ABANDONED', 'INVALIDATED', 'INCOMPLETE', 'SUBMITTED'].includes(
      latest.state,
    );
  return (
    <>
      {canProctor && (
        <ProctoredPracticeLink
          problemId={problemId}
          query={
            active
              ? { attempt: latest.attemptId }
              : versionId
                ? { version: versionId }
                : undefined
          }
        />
      )}
      <ButtonLink
        href={freePracticeHref(
          problemId,
          versionId,
          active ? latest.attemptId : undefined,
        )}
        variant={canProctor ? 'secondary' : 'primary'}
        size={canProctor ? 'medium' : 'large'}
        prefetch={false}
      >
        {active && !preview ? '자유 연습 이어 풀기' : '자유 연습하기'}
      </ButtonLink>
      {preview && (
        <p className="text-caption">
          자유 연습에서는 예시 답변과 리포트를 볼 수 있습니다. 실제 응시 기록은
          남지 않습니다.
        </p>
      )}
      {active &&
        !preview &&
        latest.pinnedProblem &&
        latest.problemVersionId !== versionId && (
          <p className="text-caption">
            진행 중인 {latest.pinnedProblem.number}판을 그대로 이어 풉니다.
          </p>
        )}
      {submissions.length > 1 ? (
        <details className="w-full text-cell">
          <summary className="cursor-pointer">
            제출 결과 보기 · {submissions.length}회
          </summary>
          {submissions.map((row) => (
            <a
              key={row.attemptId}
              className="block py-2 underline"
              href={attemptHref(row)}
            >
              {row.round}회차 · {submittedDay(row)} ·{' '}
              {row.reviewed ? '평가 완료' : '제출'}
            </a>
          ))}
        </details>
      ) : (
        submitted && (
          <ButtonLink
            href={'/problems/' + problemId + '/result'}
            prefetch={false}
          >
            제출 결과 보기
          </ButtonLink>
        )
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
