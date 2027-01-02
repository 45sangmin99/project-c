'use client';

import {
  browserAnswers,
  workspaceAssessment,
  workspaceCreated,
  workspaceStatus,
  type AssessmentSheet,
  type BrowserAnswers,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { Button, ButtonLink } from '../../ui/button';
import { api, describe, formatTime, PracticeFailure } from '../practice/api';
import { WorkspaceConsentForm } from '../practice/workspace-consent-form';
import { AssessmentFrame, AssessmentLoading } from './assessment-loading';
import type { AnswerFile } from './assessment-sheet';
import { AssessmentSolver } from './assessment-solver';
import { useBrowserEvidence } from './browser-evidence';
import { browserAnswerStore } from './browser-answers';

interface BrowserAssessmentProps {
  readonly problemId: string;
  readonly assessment: AssessmentSheet['assessment'];
  readonly versionId: string;
  readonly title: string;
  readonly minutes: number;
  readonly initialId?: string;
}

type Paper = { sheet: AssessmentSheet; answers: BrowserAnswers };
const agentReply = z.object({ answer: z.string().trim().min(1) });

function attemptHref(status: WorkspaceStatus) {
  const browser =
    status.provider === 'assessment' && status.state !== 'SUBMITTED';
  return (
    '/problems/' +
    status.problemId +
    (browser ? '/exam' : '/solve') +
    '?attempt=' +
    status.attemptId
  );
}

export function BrowserAssessment({
  problemId,
  assessment,
  versionId,
  title,
  minutes,
  initialId,
}: BrowserAssessmentProps) {
  const router = useRouter();
  const id = useRef(initialId);
  const [consent, setConsent] = useState(false);
  const [attempt, setAttempt] = useState<WorkspaceStatus>();
  const [paper, setPaper] = useState<Paper | 'submitted'>();
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const [offset, setOffset] = useState(0);
  const detail = '/problems/' + problemId;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = () => AbortSignal.any([signal, AbortSignal.timeout(20000)]);
    let timer: ReturnType<typeof setTimeout>;
    const slot = 'assessment.request.' + problemId + '.' + versionId;

    async function open() {
      setNotice('');
      let attemptId = id.current;
      if (attemptId === undefined) {
        // 동의 여부와 기존 활성 응시는 생성 API가 검사한다. 응답이 끊겨도 같은 키로 복구한다.
        const key = sessionStorage.getItem(slot) ?? crypto.randomUUID();
        sessionStorage.setItem(slot, key);
        const created = await api(
          '',
          workspaceCreated,
          { problemId, problemVersionId: versionId },
          key,
          timeout(),
        );
        if (signal.aborted) return;
        attemptId = created.attemptId;
        id.current = attemptId;
      }
      const base = '/' + z.uuid().parse(attemptId);
      let status = await api(
        base,
        workspaceStatus,
        undefined,
        undefined,
        timeout(),
      );
      if (signal.aborted) return;
      if (status.attemptId !== attemptId) throw new Error('Attempt mismatch');
      if (status.problemId === problemId && status.state === 'SUBMITTED') {
        sessionStorage.removeItem(slot);
        setAttempt(status);
        router.replace(attemptHref(status));
        return;
      }
      if (status.problemId !== problemId || status.provider !== 'assessment') {
        sessionStorage.removeItem(slot);
        setAttempt(status);
        return;
      }
      window.history.replaceState(null, '', '?attempt=' + attemptId);
      sessionStorage.removeItem(slot);
      if (status.state === 'READY') {
        status = await api(
          base + '/start',
          workspaceStatus,
          { provider: 'raon', model: 'raon-1-mini' },
          undefined,
          timeout(),
        );
        if (signal.aborted) return;
      }

      let loaded = false;
      async function update(next: WorkspaceStatus) {
        if (signal.aborted) return;
        const now = Date.parse(next.serverTime);
        setOffset(now - Date.now());
        setAttempt(next);
        if (next.state === 'SUBMITTED') {
          router.replace(attemptHref(next));
          return;
        }
        const running =
          next.state === 'RUNNING' &&
          !!next.deadlineAt &&
          Date.parse(next.deadlineAt) > now;
        if (running && !loaded) {
          const [assessment, answers] = await Promise.all([
            api(
              base + '/assessment',
              workspaceAssessment,
              undefined,
              undefined,
              timeout(),
            ),
            api(
              base + '/answers',
              browserAnswers,
              undefined,
              undefined,
              timeout(),
            ),
          ]);
          if (signal.aborted) return;
          if (
            !assessment.sheet ||
            assessment.sheet.assessment !== assessment.assessmentType
          ) {
            throw new PracticeFailure(
              'ASSESSMENT_INVALID',
              '시험 자료를 확인할 수 없어요.',
            );
          }
          loaded = true;
          setPaper({ sheet: assessment.sheet, answers });
        }
        setNotice('');
        if (next.state === 'RUNNING' || next.state === 'SUBMITTING') {
          timer = setTimeout(poll, running ? 5000 : 1500);
        }
      }
      async function poll() {
        try {
          await update(
            await api(base, workspaceStatus, undefined, undefined, timeout()),
          );
        } catch {
          if (!signal.aborted) {
            setNotice('응시 상태를 다시 확인하고 있어요.');
            timer = setTimeout(poll, 3000);
          }
        }
      }
      await update(status);
    }
    void open().catch((error: unknown) => {
      if (signal.aborted) return;
      if (error instanceof PracticeFailure && error.code === 'CONSENT') {
        setConsent(true);
        return;
      }
      if (error instanceof PracticeFailure && error.code === 'VERSION_CHANGED')
        sessionStorage.removeItem(slot);
      setNotice(describe(error));
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [problemId, versionId, retry, router]);

  const other =
    attempt &&
    (attempt.problemId !== problemId || attempt.provider !== 'assessment')
      ? attempt
      : null;
  if (
    attempt &&
    !other &&
    attempt.state === 'RUNNING' &&
    attempt.deadlineAt &&
    paper &&
    paper !== 'submitted'
  ) {
    return (
      <BrowserPaper
        key={attempt.attemptId}
        {...paper}
        evidenceEnabled={attempt.evidenceEnabled === true}
        attemptId={attempt.attemptId}
        deadline={Date.parse(attempt.deadlineAt) - offset}
        notice={notice}
        onExit={() => router.replace(detail)}
        onSubmitted={() => {
          // 제출 직후 상태를 다시 읽는 동안 입장 화면으로 되돌아가지 않는다.
          setPaper('submitted');
          setRetry((n) => n + 1);
        }}
      />
    );
  }
  const submitting =
    paper === 'submitted' ||
    attempt?.state === 'SUBMITTING' ||
    attempt?.state === 'SUBMITTED' ||
    (attempt?.state === 'RUNNING' &&
      attempt.deadlineAt &&
      Date.parse(attempt.deadlineAt) <= Date.parse(attempt.serverTime));
  const ended =
    attempt &&
    ['INCOMPLETE', 'ABANDONED', 'INVALIDATED'].includes(attempt.state);
  const exam = { title, minutes, assessment };
  if (!consent && !other && !ended && !notice) {
    return (
      <AssessmentLoading
        {...exam}
        phase={submitting ? 'submitting' : 'opening'}
      />
    );
  }
  return (
    <AssessmentFrame {...exam}>
      <section className="flex w-full max-w-2xl flex-col gap-4 rounded-panel border border-line bg-surface p-6 md:p-8">
        <h1 className="title-section">{title}</h1>
        {consent ? (
          <WorkspaceConsentForm
            browserAssessment
            submitLabel="동의하고 시험 시작"
            cancelHref={detail}
            onAgreed={() => {
              setConsent(false);
              setRetry((n) => n + 1);
            }}
          />
        ) : other ? (
          <>
            <p>기존 응시가 있어요. 먼저 해당 문제에서 풀이를 마쳐 주세요.</p>
            <ButtonLink
              prefetch={false}
              href={attemptHref(other)}
              variant="primary"
            >
              기존 응시 열기
            </ButtonLink>
          </>
        ) : (
          <>
            <p role="status">{notice || '종료된 응시입니다.'}</p>
            {notice && (
              <Button onClick={() => setRetry((n) => n + 1)}>다시 시도</Button>
            )}
            {(ended || notice) && (
              <ButtonLink href={detail}>문제로 돌아가기</ButtonLink>
            )}
          </>
        )}
      </section>
    </AssessmentFrame>
  );
}

interface BrowserPaperProps extends Paper {
  evidenceEnabled: boolean;
  attemptId: string;
  deadline: number;
  notice: string;
  onExit: () => void;
  onSubmitted: () => void;
}

function BrowserPaper({
  sheet,
  answers,
  attemptId,
  deadline,
  notice,
  onExit,
  onSubmitted,
  evidenceEnabled,
}: BrowserPaperProps) {
  const [store] = useState(() => browserAnswerStore(attemptId, answers));
  const [now, setNow] = useState(Date.now);
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState<'submit' | 'exit'>();
  const [failure, setFailure] = useState('');
  const [conflict, setConflict] = useState(false);
  const draft = useRef<AnswerFile[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const expired = now >= deadline;
  const evidence = useBrowserEvidence(
    attemptId,
    evidenceEnabled && !expired && !conflict,
  );

  async function save(next = draft.current, action?: 'submit' | 'exit') {
    clearTimeout(timer.current);
    if (closing || expired || conflict) return;
    if (action) setClosing(action);
    try {
      // 답안은 관측 서버가 지연돼도 저장한다. 제출 직전에는 미전송 조작을 한 번 더 확인한다.
      if (evidenceEnabled) {
        const flushed = evidence.flush().catch(() => undefined);
        if (action) await flushed;
      }
      if (next) await store.save(next, action === 'submit');
      if (next === draft.current) {
        draft.current = null;
        setFailure('');
        setSaving(false);
      }
      if (action === 'submit') onSubmitted();
      if (action === 'exit') onExit();
    } catch (error) {
      if (error instanceof PracticeFailure && error.code === 'ANSWER_CONFLICT')
        setConflict(true);
      if (next === draft.current) {
        setFailure(describe(error));
        setSaving(false);
      }
      setClosing(undefined);
    }
  }

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 500);
    function warn(event: BeforeUnloadEvent) {
      if (draft.current) event.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => {
      clearInterval(clock);
      clearTimeout(timer.current);
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  const solver = (
    <AssessmentSolver
      problem={sheet}
      attemptId={attemptId}
      clock={formatTime(deadline - now)}
      saving={saving}
      blocked={expired || !!closing || conflict}
      initialFiles={answers.files}
      onAction={evidence.report}
      notice={
        expired ? (
          '시간이 종료됐어요. 마지막으로 저장된 답안의 제출 상태를 확인하고 있어요.'
        ) : conflict ? (
          <>
            다른 탭에서 답안이 변경됐어요. 이 화면의 내용을 복사한 뒤{' '}
            <button
              className="underline"
              onClick={() => window.location.reload()}
            >
              서버 답안 불러오기
            </button>
          </>
        ) : failure ? (
          <>
            {failure}{' '}
            <button
              className="underline"
              disabled={!!closing}
              onClick={() => void save()}
            >
              다시 저장
            </button>
          </>
        ) : evidence.pending ? (
          '일부 조작 기록의 전송을 다시 시도하고 있어요.'
        ) : (
          notice
        )
      }
      onDraftChange={(files) => {
        draft.current = files;
        setFailure('');
        setSaving(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(
          () => void save(),
          deadline - Date.now() < 3500 ? 0 : 1200,
        );
      }}
      onAsk={async (question, files, index, signal, retryOf) =>
        (
          await api(
            '/' + attemptId + '/agent',
            agentReply,
            { question, files, index, retryOf },
            undefined,
            signal
              ? AbortSignal.any([signal, AbortSignal.timeout(60000)])
              : AbortSignal.timeout(60000),
          )
        ).answer
      }
      onSubmit={(files) => {
        draft.current = files;
        return save(files, 'submit');
      }}
      onExit={() => void save(draft.current, 'exit')}
    />
  );
  // 저장에 실패해도 답안, 현재 문항, 대화가 그대로 남도록 풀이 화면은 유지한다.
  const submitting = closing === 'submit';
  return (
    <>
      <div hidden={submitting}>{solver}</div>
      {submitting && (
        <AssessmentLoading
          phase="submitting"
          title={sheet.title}
          assessment={sheet.assessment}
          minutes={sheet.minutes}
        />
      )}
    </>
  );
}
