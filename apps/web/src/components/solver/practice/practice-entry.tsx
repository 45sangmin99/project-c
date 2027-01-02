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
import { PracticeGuide } from './practice-guide';
import { TrialEntry } from './trial-entry';
import type { GuideInfo } from '../../problems/practice-exams';
import {
  freePracticeHref,
  preparationHref,
  workspaceHref,
} from './practice-surface';

export interface PracticeEntryProps {
  readonly visitor?: boolean;
  readonly problemId: string;
  readonly versionId?: string;
  readonly canProctor: boolean;
  readonly workspace?: boolean;
  readonly guide?: GuideInfo;
}

type EntryProps = PracticeEntryProps & { readonly onDismiss?: () => void };

export function PracticeEntry(props: EntryProps) {
  if (!props.visitor) return <MemberEntry {...props} />;
  return (
    <>
      <TrialEntry {...props} />
      {!props.onDismiss && props.workspace && props.problemId === 'musinsa' && (
        <CodexLink versionId={props.versionId} />
      )}
    </>
  );
}

function CodexLink({ versionId }: { versionId?: string }) {
  return (
    <ButtonLink
      prefetch={false}
      href={workspaceHref('musinsa', versionId) + '&codex=1'}
    >
      Codex로 시작
    </ButtonLink>
  );
}

function MemberEntry({
  problemId,
  versionId,
  canProctor,
  workspace = true,
  guide,
  onDismiss,
}: EntryProps) {
  const [isOpen, setOpen] = useState(false);
  const [latest, setLatest] = useState<WorkspaceStatus | null>();
  useEffect(() => {
    if (!workspace) return;
    const abort = new AbortController();
    void api(
      '/latest/' + problemId,
      latestSchema,
      undefined,
      undefined,
      AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
    )
      .then(({ attempt }) => {
        if (!abort.signal.aborted) setLatest(attempt);
      })
      .catch(() => {
        if (!abort.signal.aborted) setLatest(null);
      });
    return () => abort.abort();
  }, [problemId, workspace]);
  const { rows } = useHistory(!onDismiss);
  const submissions = rows?.filter((row) => row.problemId === problemId) ?? [];
  const submitted = latest?.state === 'SUBMITTED' || submissions.length > 0;
  const active =
    latest &&
    !['ABANDONED', 'INVALIDATED', 'INCOMPLETE', 'SUBMITTED'].includes(
      latest.state,
    );
  const attemptId = active ? latest.attemptId : undefined;
  const practiceHref = workspaceHref(problemId, versionId, attemptId);
  const resumeDirectly = active && latest.state === 'RUNNING';
  const dialog = guide && (onDismiss || isOpen) && (
    <PracticeGuide
      info={guide}
      onDismiss={onDismiss ?? (() => setOpen(false))}
      entry={{
        detailHref: onDismiss ? '/problems/' + problemId : undefined,
        examHref:
          workspace && canProctor
            ? preparationHref(problemId, versionId, attemptId)
            : undefined,
        practiceHref: !workspace
          ? undefined
          : resumeDirectly
            ? practiceHref
            : preparationHref(problemId, versionId, attemptId, 'off'),
        checkingAttempt: workspace && latest === undefined,
        resuming: !!attemptId,
      }}
    />
  );
  if (onDismiss) return dialog;
  return (
    <>
      {guide ? (
        <>
          <Button variant="primary" size="large" onClick={() => setOpen(true)}>
            응시하기
          </Button>
          <ButtonLink href={freePracticeHref(problemId)} prefetch={false}>
            자유 연습하기 (예시)
          </ButtonLink>
          <StudioDemoLink />
          {dialog}
        </>
      ) : (
        <>
          {canProctor && (
            <ProctoredPracticeLink
              problemId={problemId}
              versionId={versionId}
              attemptId={attemptId}
            />
          )}
          <PracticeButtons
            problemId={problemId}
            versionId={versionId}
            attemptId={attemptId}
            canProctor={canProctor}
            workspace={workspace}
          />
        </>
      )}
      {workspace &&
        problemId === 'musinsa' &&
        latest !== undefined &&
        !active && <CodexLink versionId={versionId} />}
      {active &&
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

function StudioDemoLink() {
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }
  return (
    <>
      <ButtonLink href="/prototype/studio" prefetch={false}>
        새 풀이 화면 체험하기 β
      </ButtonLink>
      <p className="text-caption">
        실제 응시와 별개로 로컬 서버에서 예제 문제를 엽니다.
      </p>
    </>
  );
}

export function PracticeButtons({
  problemId,
  versionId,
  attemptId,
  canProctor,
  workspace,
}: {
  readonly problemId: string;
  readonly versionId?: string;
  readonly attemptId?: string;
  readonly canProctor?: boolean;
  readonly workspace?: boolean;
}) {
  return (
    <>
      <ButtonLink
        prefetch={false}
        href={freePracticeHref(problemId)}
        variant={canProctor ? 'secondary' : 'primary'}
        size={canProctor ? 'medium' : 'large'}
      >
        자유 연습하기
      </ButtonLink>
      {workspace ? (
        <ButtonLink
          href={workspaceHref(problemId, versionId, attemptId)}
          prefetch={false}
        >
          {attemptId ? '가상환경에서 이어 풀기' : '가상환경에서 연습하기'}
        </ButtonLink>
      ) : (
        <Button disabled>가상환경에서 연습하기</Button>
      )}
      <p className="text-caption" role="status">
        {workspace
          ? '자유 연습은 예시로 진행됩니다. 가상환경에서는 작업 파일과 활동, 제출 기록이 저장됩니다.'
          : '자유 연습은 이 탭에서 바로 시작할 수 있어요. 가상환경은 실습 자료가 준비되면 열립니다.'}
      </p>
      <StudioDemoLink />
    </>
  );
}
