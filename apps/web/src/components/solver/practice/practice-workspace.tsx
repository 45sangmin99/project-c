'use client';
import { redirect } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  workspaceCreated,
  workspaceStatus,
  type AssessmentSheet,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { Button, ButtonLink } from '../../ui/button';
import { ProctoringGate } from '../../proctoring/proctoring-gate';
import {
  allowLeaving,
  finishPractice,
} from '../../proctoring/proctoring-session';
import {
  api,
  attemptPath,
  describe,
  PracticeFailure,
  TrialAccessDenied,
} from './api';
import { loadTrial } from './event-trial';
import { TrialRecord } from './trial-record';
import { ChangeConfirmation } from './change-confirmation';
import type { ProblemBrief } from './problem-panel';
import { WorkDesktop } from './work-desktop';
import { CodexStart } from '../ade/codex-start';
import { AdeWorkspace } from '../ade/ade-workspace';
import { WorkspaceConsentForm } from './workspace-consent-form';
import { openWorkspace } from './open-workspace';
import { PreparingWorkspace } from './preparing-workspace';
import { Submission } from './file-panes';
import { AssessmentLoading } from '../assessment/assessment-loading';

export interface PracticeProps extends ProblemBrief {
  readonly problemId: string;
  readonly assessmentType?: AssessmentSheet['assessment'];
  readonly sectionVersionId?: string;
  readonly initialId?: string;
  readonly prepared?: boolean;
  readonly versionId?: string;
  /** 켜면 문제를 시작한 뒤 새 풀이 화면을 연다. 넣지 않으면 기존 화면이다. */
  readonly isAde?: boolean;
  readonly musinsaCodex?: boolean;
  readonly codexDraft?: string;
  readonly isTrial?: boolean;
  readonly resultFooter?: ReactNode;
}
function Page({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <ProctoringGate>
      <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-6 py-12">
        <h1 className="sphinx-title">{title}</h1>
        <div className="text-reading mt-5 grid gap-5">{children}</div>
      </main>
    </ProctoringGate>
  );
}

const labels = {
  QUEUED: '작업 공간을 기다리고 있어요',
  PREPARING: '작업 공간을 준비하고 있어요',
  SAVING: '작업을 보관하고 있어요',
  AWAY: '작업을 보관했어요',
  RECOVERING: '작업 환경을 복구하고 있어요',
  SUBMITTING: '제출 파일을 확인하고 있어요',
  ABANDONED: '응시가 종료됐습니다',
  INVALIDATED: '다시 응시할 수 있어요',
  INCOMPLETE: '서술형 답안을 제출하지 않았어요',
};

export function PracticeWorkspace(props: PracticeProps) {
  const { problemId, initialId, versionId, prepared, isTrial } = props;
  const codex = props.musinsaCodex && problemId === 'musinsa' && !isTrial;
  const [codexDraft, setCodexDraft] = useState('');
  const [revoked, setRevoked] = useState(false);
  const [actionError, setActionError] = useState('');
  const [changed, setChanged] = useState(false);
  const [attempt, setAttempt] = useState<WorkspaceStatus | null>(null);
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const current = useRef(initialId);
  const mounted = useRef(false);
  const [offset, setOffset] = useState(0);
  const time = useRef(0);
  const adopt = useCallback(
    (result: WorkspaceStatus) => {
      if (!mounted.current) return;
      if (
        isTrial &&
        (!result.trial ||
          result.attemptId !== initialId ||
          result.problemId !== problemId)
      ) {
        setRevoked(true);
        return;
      }
      const now = Date.parse(result.serverTime);
      if (now < time.current) return;
      time.current = now;
      setOffset(now - Date.now());
      setAttempt((previous) =>
        previous?.attemptId === result.attemptId && !result.pinnedProblem
          ? { ...result, pinnedProblem: previous.pinnedProblem }
          : result,
      );
    },
    [isTrial, initialId, problemId],
  );
  const open = useCallback(
    async (signal?: AbortSignal) => {
      setNotice('');
      if (isTrial) {
        if (!initialId) {
          setRevoked(true);
          return;
        }
        setAttempt(null);
        const result = await loadTrial(problemId, initialId, signal);
        if (!signal?.aborted) adopt(result);
        return;
      }
      const slot =
        'practice.request.' +
        problemId +
        (versionId ? '.' + versionId : '') +
        (codex ? '.codex' : '');
      let id = current.current;
      if (!id) {
        // 생성 API가 동의 버전을 먼저 확인한다. 이미 동의한 사람에게는
        // 같은 검사를 위한 별도 왕복이 필요 없다.
        if (signal?.aborted || !mounted.current) return;
        setConsent(false);
        const key = sessionStorage.getItem(slot) ?? crypto.randomUUID();
        sessionStorage.setItem(slot, key);
        const result = await api(
          '',
          workspaceCreated,
          {
            problemId,
            problemVersionId: versionId,
            ...(codex ? { musinsaCodex: true } : {}),
          },
          key,
          signal,
        ).catch((error: unknown) => {
          if (error instanceof PracticeFailure && error.code === 'CONSENT') {
            if (!signal?.aborted && mounted.current) setConsent(true);
            return null;
          }
          if (
            error instanceof PracticeFailure &&
            error.code === 'VERSION_CHANGED'
          ) {
            sessionStorage.removeItem(slot);
            if (!signal?.aborted) setChanged(true);
          }
          throw error;
        });
        if (!result || signal?.aborted || !mounted.current) return;
        id = result.attemptId;
      }
      const result = await openWorkspace(
        id,
        signal,
        prepared && id === initialId,
      );
      if (signal?.aborted || !mounted.current) return;
      current.current = id;
      sessionStorage.removeItem(slot);
      if (result.problemId === problemId) {
        const url = new URL(location.href);
        url.searchParams.delete('version');
        url.searchParams.set('attempt', id);
        window.history.replaceState(null, '', url);
      }
      adopt(result);
    },
    [problemId, versionId, initialId, prepared, adopt, isTrial, codex],
  );

  useEffect(() => {
    mounted.current = true;
    const abort = new AbortController();
    void open(abort.signal).catch((error) => {
      if (abort.signal.aborted) return;
      if (error instanceof TrialAccessDenied) setRevoked(true);
      else setNotice(describe(error));
    });
    return () => {
      mounted.current = false;
      abort.abort();
    };
  }, [open, retry]);

  const id = attempt?.attemptId;
  const state = attempt?.state;
  const isPending = attempt?.trial?.analysisPending;
  useEffect(() => {
    if (!isTrial || revoked) return;
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('sphinx-trial');
    channel?.addEventListener('message', (event) => {
      if (event.data === initialId) setRevoked(true);
    });
    const hide = () => {
      document.documentElement.hidden = true;
    };
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      channel?.close();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [isTrial, revoked, initialId]);
  useEffect(() => {
    if (
      !id ||
      !state ||
      revoked ||
      (!isTrial &&
        ['SUBMITTED', 'ABANDONED', 'INVALIDATED', 'INCOMPLETE'].includes(state))
    )
      return;
    const delay =
      state === 'RUNNING'
        ? 4000
        : state === 'PREPARING'
          ? 700
          : isTrial &&
              (state === 'AWAY' || (state === 'SUBMITTED' && !isPending))
            ? 15000
            : 1500;
    let pending: AbortController | undefined;
    let handle: number;
    const poll = async () => {
      clearTimeout(handle);
      pending?.abort();
      const abort = new AbortController();
      pending = abort;
      try {
        const result = isTrial
          ? await loadTrial(
              problemId,
              id,
              AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
            )
          : await openWorkspace(id, abort.signal);
        if (!abort.signal.aborted) {
          adopt(result);
          setNotice('');
        }
      } catch (error) {
        if (abort.signal.aborted) return;
        if (error instanceof TrialAccessDenied) {
          setRevoked(true);
          return;
        }
        setNotice('응시 상태를 다시 확인하고 있습니다.');
      }
      if (!abort.signal.aborted)
        handle = window.setTimeout(() => void poll(), delay);
    };
    const refresh = () => {
      if (!document.hidden) void poll();
    };
    if (isTrial) {
      window.addEventListener('focus', refresh);
      document.addEventListener('visibilitychange', refresh);
    }
    handle = window.setTimeout(() => void poll(), 1000);
    return () => {
      pending?.abort();
      clearTimeout(handle);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [id, state, adopt, isTrial, problemId, revoked, isPending]);
  useEffect(() => {
    if (
      state &&
      !['RUNNING', 'READY'].includes(state) &&
      document.fullscreenElement
    )
      void document.exitFullscreen().catch(() => undefined);
  }, [state]);

  useEffect(() => {
    if (isTrial) return;
    // 로그인하려면 다른 탭을 열어야 하므로 푸는 동안만 창을 벗어났다고 알린다.
    allowLeaving(state !== 'RUNNING');
    // 응시가 끝나도 화면을 옮기지 않으므로 여기에서 카메라를 끈다.
    if (
      state &&
      ['SUBMITTED', 'ABANDONED', 'INVALIDATED', 'INCOMPLETE'].includes(state)
    ) {
      finishPractice(problemId).catch(reportError);
    }
    return () => allowLeaving(false);
  }, [state, problemId, isTrial]);

  if (revoked)
    return (
      <Page title="체험 기록을 열 수 없어요">
        <p>로그인 중이거나 이 브라우저에 남아 있는 체험 기록이 없어요.</p>
        <ButtonLink href={'/problems/' + problemId}>문제로 돌아가기</ButtonLink>
      </Page>
    );

  if (changed)
    return (
      <Page title="문제가 업데이트됐어요">
        <ChangeConfirmation problemId={problemId} previous={versionId} />
      </Page>
    );
  if (consent)
    return (
      <Page title="연습을 시작하기 전에">
        <WorkspaceConsentForm
          submitLabel="동의하고 응시하기"
          cancelHref={'/problems/' + problemId}
          onAgreed={open}
        />
      </Page>
    );
  if (!attempt && !notice && initialId && props.assessmentType) {
    return (
      <ProctoringGate>
        <AssessmentLoading
          phase="checking"
          title={props.title}
          assessment={props.assessmentType}
        />
      </ProctoringGate>
    );
  }
  if (!attempt)
    return (
      <Page
        title={
          notice ? '응시 환경을 열 수 없어요' : '응시 정보를 확인하고 있어요'
        }
      >
        <p role="status">{notice || props.title}</p>
        {notice && (
          <div className="flex gap-3">
            <Button onClick={() => setRetry((n) => n + 1)}>다시 시도</Button>
            <ButtonLink href={'/problems/' + problemId}>
              문제로 돌아가기
            </ButtonLink>
          </div>
        )}
      </Page>
    );
  if (attempt.problemId !== problemId)
    return (
      <Page title="진행 중인 다른 연습이 있어요">
        <p>한 번에 한 문제만 풀 수 있어요. 먼저 열어 둔 문제로 이동하세요.</p>
        <ButtonLink
          href={
            '/problems/' +
            attempt.problemId +
            '/solve?attempt=' +
            attempt.attemptId
          }
          variant="primary"
        >
          진행 중인 문제 열기
        </ButtonLink>
      </Page>
    );
  if (attempt.state === 'SUBMITTED') {
    const submission = (
      <Submission
        key={attempt.attemptId}
        attempt={attempt}
        title={props.title}
        onAnalysisAccepted={() =>
          setAttempt((currentAttempt) =>
            currentAttempt?.trial && !currentAttempt.trial.reviewed
              ? {
                  ...currentAttempt,
                  trial: {
                    ...currentAttempt.trial,
                    analysisPending: true,
                    analysisError: null,
                  },
                }
              : currentAttempt,
          )
        }
      />
    );
    return isTrial ? (
      <div data-result-shell="" className="contents">
        {submission}
        {props.resultFooter}
      </div>
    ) : (
      submission
    );
  }
  if (
    codex &&
    !attempt.model &&
    ['QUEUED', 'PREPARING', 'READY'].includes(attempt.state)
  )
    return (
      <ProctoringGate isFullHeight>
        <CodexStart
          key={attempt.attemptId}
          problem={props}
          attempt={attempt}
          notice={notice}
          adopt={(next, draft) => {
            setCodexDraft(draft);
            adopt(next);
          }}
        />
      </ProctoringGate>
    );
  if (attempt.state === 'READY' || attempt.state === 'RUNNING') {
    // 내 활동의 기존 이어 풀기 주소도 서버가 확인한 브라우저 응시로 돌려보낸다.
    if (!isTrial && attempt.provider === 'assessment')
      redirect('/problems/' + problemId + '/exam?attempt=' + attempt.attemptId);
    const Studio = isTrial || props.isAde ? AdeWorkspace : WorkDesktop;
    const studio = (
      <Studio
        key={attempt.generation}
        problem={{
          ...props,
          codexDraft,
          ...attempt.pinnedProblem,
          // 이어 푸는 동안 공개 버전이 바뀌었으면 새 지문을 섞지 않는다.
          sections:
            attempt.pinnedProblem?.sections ??
            ((attempt.problemVersionId ?? undefined) === props.sectionVersionId
              ? props.sections
              : undefined),
        }}
        attempt={attempt}
        adopt={adopt}
        offset={offset}
        serverNotice={notice}
      />
    );
    return isTrial ? (
      studio
    ) : (
      <ProctoringGate isFullHeight>{studio}</ProctoringGate>
    );
  }
  return (
    <Page title={labels[attempt.state]}>
      {isTrial && <TrialRecord attempt={attempt} />}
      {attempt.state === 'QUEUED' && (
        <>
          <p role="status">
            현재 대기 순서 {attempt.queuePosition ?? '확인 중'} · 대기 중에는
            풀이 시간이 줄지 않습니다.
          </p>
          {!isTrial && (
            <Button
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void api(
                  '/' + attempt.attemptId + '/abandon',
                  workspaceStatus,
                  {
                    confirm: true,
                  },
                )
                  .then(adopt)
                  .catch((error) => setNotice(describe(error)))
                  .finally(() => setBusy(false));
              }}
            >
              대기 취소
            </Button>
          )}
        </>
      )}
      {attempt.state === 'PREPARING' && (
        <PreparingWorkspace attempt={attempt} offset={offset} />
      )}
      <p role="status" className="empty:hidden">
        {actionError ||
          notice ||
          attempt.notice ||
          (isTrial &&
            attempt.state === 'AWAY' &&
            '마감 전까지 같은 브라우저에서 이어 풀 수 있어요. 마감되면 저장한 파일을 자동 제출해요.') ||
          (isTrial &&
            attempt.state === 'SAVING' &&
            '파일과 대화를 저장하고 있어요. 풀이 시간은 계속 흘러요.') ||
          (attempt.state !== 'PREPARING' &&
            attempt.state !== 'QUEUED' &&
            (!isTrial || attempt.state === 'RECOVERING') &&
            '개인 작업 폴더와 실행기가 준비되면 실습 화면이 열립니다.')}
      </p>
      {attempt.deadlineAt && !attempt.pausedAt && (
        <p className="text-cell">
          마감 {new Date(attempt.deadlineAt).toLocaleString('ko-KR')}
        </p>
      )}
      {attempt.state === 'AWAY' && (
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setActionError('');
            void api(
              attemptPath(attempt.attemptId, isTrial) + '/resume',
              workspaceStatus,
              {},
            )
              .then(adopt)
              .catch((err) => {
                if (err instanceof TrialAccessDenied) setRevoked(true);
                else
                  setActionError(
                    describe(err) + (isTrial ? ' 저장본은 유지돼요.' : ''),
                  );
              })
              .finally(() => setBusy(false));
          }}
        >
          이어서 풀기
        </Button>
      )}
      {attempt.state !== 'SUBMITTING' && (
        <ButtonLink href={'/problems/' + problemId}>문제로 돌아가기</ButtonLink>
      )}
    </Page>
  );
}
