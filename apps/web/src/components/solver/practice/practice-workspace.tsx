'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  workspaceConsentStatus,
  workspaceCreated,
  workspaceStatus,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { Button, ButtonLink } from '../../ui/button';
import { ProctoringGate } from '../../proctoring/proctoring-gate';
import {
  allowLeaving,
  finishPractice,
} from '../../proctoring/proctoring-session';
import { api, describe, PracticeFailure } from './api';
import { ChangeConfirmation } from './change-confirmation';
import type { ProblemBrief } from './problem-panel';
import { WorkDesktop } from './work-desktop';
import { WorkspaceConsentForm } from './workspace-consent-form';
import { openWorkspace } from './open-workspace';
import { PreparingWorkspace } from './preparing-workspace';
import { Surface, useDesktopMotion } from '../mac-desktop/surface';
import { AppIcon } from '../desktop-art';
import { Submission } from './file-panes';

export interface PracticeProps extends ProblemBrief {
  readonly problemId: string;
  readonly sectionVersionId?: string;
  readonly initialId?: string;
  readonly versionId?: string;
}
function Page({
  title,
  children,
  pending = false,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly pending?: boolean;
}) {
  const reduced = useDesktopMotion();
  if (pending)
    return (
      <ProctoringGate>
        <Surface
          className="mac-desktop grid place-items-center px-5"
          locked
          reduced={reduced}
        >
          <section
            className="yl-glass-window w-[min(100%,32rem)]"
            style={{ containerType: 'inline-size' }}
          >
            <div className="flex h-11 items-center justify-center gap-2 text-cell font-semibold">
              <AppIcon app="files" size={20} /> 작업 공간
            </div>
            <div className="max-h-[75dvh] overflow-auto rounded-[14px] bg-(--surface) p-6">
              <h1 className="title-dialog">{title}</h1>
              <div className="text-reading mt-3 grid gap-4">{children}</div>
            </div>
          </section>
        </Surface>
      </ProctoringGate>
    );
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
  const { problemId, initialId, versionId } = props;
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
  const adopt = useCallback((result: WorkspaceStatus) => {
    if (!mounted.current) return;
    const now = Date.parse(result.serverTime);
    if (now < time.current) return;
    time.current = now;
    setOffset(now - Date.now());
    setAttempt((previous) =>
      previous?.attemptId === result.attemptId && !result.pinnedProblem
        ? { ...result, pinnedProblem: previous.pinnedProblem }
        : result,
    );
  }, []);
  const open = useCallback(
    async (signal?: AbortSignal) => {
      setNotice('');
      const slot =
        'practice.request.' + problemId + (versionId ? '.' + versionId : '');
      let id = current.current;
      if (!id) {
        const choice = await api(
          '/consent',
          workspaceConsentStatus,
          undefined,
          undefined,
          signal,
        );
        if (signal?.aborted) return;
        if (choice.required) {
          setConsent(true);
          return;
        }
        setConsent(false);
        const key = sessionStorage.getItem(slot) ?? crypto.randomUUID();
        sessionStorage.setItem(slot, key);
        const result = await api(
          '',
          workspaceCreated,
          { problemId, problemVersionId: versionId },
          key,
          signal,
        ).catch((error: unknown) => {
          if (
            error instanceof PracticeFailure &&
            error.code === 'VERSION_CHANGED'
          ) {
            sessionStorage.removeItem(slot);
            if (!signal?.aborted) setChanged(true);
          }
          throw error;
        });
        id = result.attemptId;
      }
      const result = await openWorkspace(id, signal);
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
    [problemId, versionId, adopt],
  );

  useEffect(() => {
    mounted.current = true;
    const abort = new AbortController();
    void open(abort.signal).catch((error) => {
      if (!abort.signal.aborted) setNotice(describe(error));
    });
    return () => {
      mounted.current = false;
      abort.abort();
    };
  }, [open, retry]);

  const id = attempt?.attemptId;
  const state = attempt?.state;
  useEffect(() => {
    if (
      !id ||
      !state ||
      ['SUBMITTED', 'ABANDONED', 'INVALIDATED', 'INCOMPLETE'].includes(state)
    )
      return;
    const abort = new AbortController();
    let handle: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await openWorkspace(id, abort.signal);
        if (!abort.signal.aborted) {
          adopt(result);
          setNotice('');
        }
      } catch {
        if (!abort.signal.aborted)
          setNotice('응시 상태를 다시 확인하고 있습니다.');
      }
      if (!abort.signal.aborted)
        handle = setTimeout(
          () => void poll(),
          state === 'RUNNING' ? 4000 : state === 'PREPARING' ? 700 : 1500,
        );
    };
    handle = setTimeout(() => void poll(), 1000);
    return () => {
      abort.abort();
      clearTimeout(handle);
    };
  }, [id, state, adopt]);
  useEffect(() => {
    if (
      state &&
      !['RUNNING', 'READY'].includes(state) &&
      document.fullscreenElement
    )
      void document.exitFullscreen().catch(() => undefined);
  }, [state]);

  useEffect(() => {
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
  }, [state, problemId]);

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
  if (attempt.state === 'SUBMITTED')
    return (
      <Submission
        key={attempt.attemptId}
        attempt={attempt}
        title={props.title}
      />
    );
  if (attempt.state === 'READY' || attempt.state === 'RUNNING') {
    return (
      <ProctoringGate isFullHeight>
        <WorkDesktop
          key={attempt.generation}
          problem={{
            ...props,
            ...attempt.pinnedProblem,
            // 이어 푸는 동안 공개 버전이 바뀌었으면 새 지문을 섞지 않는다.
            sections:
              attempt.pinnedProblem?.sections ??
              ((attempt.problemVersionId ?? undefined) ===
              props.sectionVersionId
                ? props.sections
                : undefined),
          }}
          attempt={attempt}
          adopt={adopt}
          offset={offset}
          serverNotice={notice}
        />
      </ProctoringGate>
    );
  }
  return (
    <Page
      title={labels[attempt.state]}
      pending={[
        'QUEUED',
        'PREPARING',
        'RECOVERING',
        'SAVING',
        'SUBMITTING',
      ].includes(attempt.state)}
    >
      {attempt.state === 'QUEUED' && (
        <>
          <p role="status">
            현재 대기 순서 {attempt.queuePosition ?? '확인 중'} · 대기 중에는
            풀이 시간이 줄지 않습니다.
          </p>
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void api('/' + attempt.attemptId + '/abandon', workspaceStatus, {
                confirm: true,
              })
                .then(adopt)
                .catch((error) => setNotice(describe(error)))
                .finally(() => setBusy(false));
            }}
          >
            대기 취소
          </Button>
        </>
      )}
      {attempt.state === 'PREPARING' && (
        <PreparingWorkspace attempt={attempt} offset={offset} />
      )}
      <p role="status" className="empty:hidden">
        {notice ||
          attempt.notice ||
          (attempt.state !== 'PREPARING' &&
            attempt.state !== 'QUEUED' &&
            '개인 작업 폴더와 실행기가 준비되면 바탕화면이 열립니다.')}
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
            void api('/' + attempt.attemptId + '/resume', workspaceStatus, {})
              .then(adopt)
              .catch((err) => setNotice(describe(err)))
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
