'use client';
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
  type WorkspaceStatus,
  type WorkspaceSubmit,
} from '@project-c/contracts';
import { setDeadline } from '../../proctoring/deadline';
import { finishPractice } from '../../proctoring/proctoring-session';
import { Button } from '../../ui/button';
import { Desktop } from '../desktop';
import { LiveStudio } from './live-studio';
import { LiveAssessment } from '../assessment/live-assessment';
import { activeProvider, nativeProvider } from './studio-session';
import { AppIcon } from '../desktop-art';
import { CodeWindow } from '../code-window';
import { BrowserWindow, Repository } from '../project-apps';
import { KakaoTalk } from '../kakao-talk';
import { PracticeTerminal } from './practice-terminal';
import { useWorkFiles } from './use-work-files';
import { useWindows } from '../mac-desktop/use-windows';
import { AgentWindow, StaffWindow } from './conversation';
import { FilesWindow, Preview } from './file-panes';
import { api, describe, formatBytes, formatTime, PracticeFailure } from './api';
import { usePracticeLink, type PracticeLink } from './use-practice-link';
import type { PracticeProps } from './practice-workspace';

interface Props {
  readonly problem: PracticeProps;
  readonly attempt: WorkspaceStatus;
  readonly adopt: (next: WorkspaceStatus) => void;
  readonly offset: number;
  readonly serverNotice: string;
}
type Modal =
  'exit' | 'abandon' | 'submit' | 'warning' | 'oversize' | 'discard' | null;
function Dialog({
  heading,
  children,
  cancel,
  login = false,
}: {
  readonly heading: string;
  readonly children: ReactNode;
  readonly cancel?: () => void;
  readonly login?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="work-prompt"
      className="m-auto w-[min(92vw,29rem)] rounded-panel border border-divider bg-surface p-6 text-ink shadow-dialog backdrop:bg-(--backdrop)"
      onCancel={(e) => {
        e.preventDefault();
        cancel?.();
      }}
    >
      {login ? (
        <div
          className="yl-glass-window outline outline-1 outline-white/70"
          style={{ containerType: 'inline-size' }}
        >
          <div className="yl-bar flex h-11 items-center justify-center gap-2 text-cell">
            <AppIcon app="vsc" size={21} /> 작업 공간
          </div>
          <div className="grid max-h-[75dvh] gap-3 overflow-auto rounded-[14px] bg-(--soft) p-6 text-center shadow-[0_1px_3px_#1419371c] max-sm:p-4">
            <h2 id="work-prompt" className="title-dialog">
              {heading}
            </h2>
            {children}
          </div>
        </div>
      ) : (
        <>
          <h2 id="work-prompt" className="title-dialog">
            {heading}
          </h2>
          <div className="text-reading mt-4 grid gap-4">{children}</div>
        </>
      )}
    </dialog>
  );
}

export function WorkDesktop(props: Props) {
  const link = usePracticeLink(props.attempt);
  return <WorkDesktopView {...props} link={link} />;
}

type WorkDesktopViewProps = Omit<Props, 'adopt'> & {
  readonly link: PracticeLink;
} & (
    | { readonly adopt: Props['adopt']; readonly local?: never }
    | {
        readonly adopt?: never;
        readonly local: {
          onSubmit: () => void;
          onExit: () => void;
          preview?: boolean;
        };
      }
  );

export function WorkDesktopView({
  link,
  local,
  problem,
  attempt,
  adopt,
  offset,
  serverNotice,
}: WorkDesktopViewProps) {
  const ready = attempt.state === 'READY';
  const studio = !local || !!local.preview;
  const preparation = useWindows('orca');
  const windows = useWindows(studio ? 'orca' : 'vsc');
  const { send, current, notice, setNotice, connected } = link;
  const base = '/' + attempt.attemptId;
  const [now, setNow] = useState(() => Date.now());
  const [selected, setSelected] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState('');
  const [flags, setFlags] = useState<WorkspaceSubmit>({
    stopActiveRun: false,
    confirmWarnings: false,
  });
  const submitting = useRef<{ key: string; body: string } | null>(null);
  const previous = useRef(attempt.state);
  const stoppedAt = !ready
    ? attempt.pausedAt
      ? Date.parse(attempt.pausedAt)
      : current.state === 'PAUSED'
        ? current.pausedSince
        : undefined
    : undefined;
  const isPaused = stoppedAt !== undefined;
  const time = stoppedAt ?? now + offset;
  const until = ready ? attempt.prepareUntil : attempt.deadlineAt;
  const remaining = until ? Date.parse(until) - time : 0;
  const choosing =
    ready && remaining <= 0 && !attempt.extended && !attempt.model;
  const provider = activeProvider(current, attempt);
  const [legacy, setLegacy] = useState(false);
  const onLegacy = useCallback(() => setLegacy(true), []);
  // 기존 기업 과제·자유 연습·개인 CLI로 이미 시작한 응시는 기존 작업 공간을 유지한다.
  const assessment =
    !local &&
    !legacy &&
    !!attempt.problemVersionId &&
    attempt.problemId.startsWith('rastra-') &&
    (!provider || provider === 'raon');
  const personal = provider === 'antigravity';
  const model =
    attempt.model ??
    (current.models.includes(selected) ? selected : (current.models[0] ?? ''));
  const untimed = !!local?.preview && !until;
  const blocked =
    !connected || busy || (!untimed && remaining <= 0) || isPaused;
  const work = useWorkFiles(
    link,
    windows,
    !ready && !assessment,
    blocked,
    () => setModal('discard'),
    studio ? 'orca' : 'vsc',
    !local && attempt.evidenceEnabled === true,
  );
  const { dirty, draft, shared, statement } = work;
  const project = {
    id: problem.problemId,
    title: problem.title,
    client: problem.client,
    request: problem.request,
    materials: link.files.map(({ path }) => ({ path, description: '' })),
  };
  const canStart =
    !blocked &&
    !!provider &&
    current.loginReady &&
    current.models.includes(model);
  const bytes = link.files.reduce((n, f) => n + f.size, 0);
  const feedback = serverNotice || notice || attempt.notice || link.warnings[0];
  const close = () => {
    if (!busy) setModal(null);
  };
  const problemWindow = () => {
    if (statement) shared.onOpen(statement);
    else windows.open('slack');
  };

  // 감독 연결이 끊겨 화면을 가려도 남은 시간을 보여 준다.
  useEffect(() => {
    setDeadline(until && !isPaused ? Date.parse(until) - offset : null);
    return () => setDeadline(null);
  }, [until, isPaused, offset]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (previous.current === 'READY' && !ready) {
      send({ type: 'file.list' });
    }
    previous.current = attempt.state;
  }, [attempt.state, ready, send]);
  useEffect(() => {
    if (ready) return;
    const report = (
      action:
        'fullscreen.exit' | 'tab.hidden' | 'focus.lost' | 'focus.returned',
    ) => send({ type: 'web.action', data: { action } });
    const screen = () => {
      if (!document.fullscreenElement) {
        report('fullscreen.exit');
        setNotice('전체화면이 해제됐습니다. 풀이 시간은 계속 흐릅니다.');
      }
    };
    const visibility = () => {
      if (document.hidden) {
        report('tab.hidden');
        setNotice(
          '다른 탭으로 이동했거나 창을 최소화했습니다. 풀이 시간은 계속 흐릅니다.',
        );
      }
    };
    const blur = () => report('focus.lost'),
      focus = () => report('focus.returned');
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    document.addEventListener('fullscreenchange', screen);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', focus);
      document.removeEventListener('fullscreenchange', screen);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [ready, send, setNotice]);

  useEffect(() => {
    if (!ready && connected && windows.active === 'slack')
      send({ type: 'web.action', data: { action: 'staff.open' } });
  }, [ready, connected, windows.active, send]);

  async function action(name: string, body: unknown = {}) {
    if (local) {
      local.onExit();
      return;
    }
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      const result = await api(base + '/' + name, workspaceStatus, body);
      adopt(result);
      setModal(null);
      // 임시로 나가면 화면은 그대로여도 풀지 않으므로 카메라를 끈다.
      if (name === 'leave')
        finishPractice(problem.problemId).catch(reportError);
    } catch (error) {
      setNotice(describe(error));
      setModal(null);
    } finally {
      setBusy(false);
    }
  }
  function start() {
    if (!canStart || !provider) return;
    if (!document.fullscreenElement) {
      void document.documentElement
        .requestFullscreen?.()
        .catch(() => setNotice('브라우저가 전체화면을 허용하지 않았습니다.'));
    }
    void action('start', {
      provider,
      model,
    });
  }
  function askSubmit() {
    work.finishEdit();
    // 선택·서술 답안에는 코드 빌드 방법을 담은 README가 필요하지 않다.
    setFlags({ stopActiveRun: false, confirmWarnings: assessment });
    setWarning('');
    if (bytes > attempt.submissionLimit) {
      setModal('oversize');
      return;
    }
    setModal('submit');
  }
  async function submit(choice: WorkspaceSubmit) {
    if (local) {
      setModal(null);
      local.onSubmit();
      return;
    }
    if (busy) return;
    setBusy(true);
    const body = JSON.stringify(choice);
    if (!submitting.current || submitting.current.body !== body)
      submitting.current = { key: crypto.randomUUID(), body };
    try {
      await api(
        base + '/submit',
        workspaceCreated,
        choice,
        submitting.current.key,
      );
      setModal(null);
      adopt(await api(base, workspaceStatus));
    } catch (error) {
      if (
        error instanceof PracticeFailure &&
        (error.code === 'BUSY' || error.code === 'README')
      ) {
        setWarning(error.message);
        setFlags({
          ...choice,
          ...(error.code === 'BUSY'
            ? { stopActiveRun: true }
            : { confirmWarnings: true }),
        });
        setModal('warning');
      } else if (error instanceof PracticeFailure && error.code === 'OVERSIZE')
        setModal('oversize');
      else {
        setNotice(describe(error));
        setModal(null);
      }
    } finally {
      setBusy(false);
    }
  }
  const cancel = (
    <Button disabled={busy} onClick={close}>
      계속 작업하기
    </Button>
  );
  const editor = (
    <CodeWindow
      {...shared}
      active={windows.active === 'vsc'}
      selected={draft.path}
      tabs={work.tabs}
      onEdit={(file) => work.edit(file.text)}
      onCloseTab={work.closeTab}
      onGit={() => windows.open('github')}
      workspace={{
        statement,
        canSave: dirty && !blocked,
        onSave: work.save,
        editorEvents: work.editorEvents,
        onPath: work.changePath,
        onPreview: work.previewHtml,
        shellOpen: current.terminals.includes('bash'),
        terminal: (visible) => (
          <PracticeTerminal
            kind="bash"
            link={link}
            live={visible && !blocked}
          />
        ),
      }}
    />
  );
  const agent = (
    <AgentWindow
      inline={studio}
      link={link}
      attempt={attempt}
      request={ready ? '' : problem.request}
      windows={windows}
      work={work}
      model={model}
      onModel={setSelected}
      onStart={start}
      disabled={ready ? !canStart : blocked}
    />
  );
  return (
    <div
      className="h-dvh overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDropCapture={(e) => e.preventDefault()}
    >
      <div className="contents" inert={!connected || link.blocked}>
        {assessment && adopt ? (
          <LiveAssessment
            attempt={attempt}
            prepared={!!problem.prepared}
            link={link}
            blocked={blocked || !!modal}
            clock={formatTime(remaining)}
            adopt={adopt}
            onLegacy={onLegacy}
            onExit={() => setModal('exit')}
            onSubmit={askSubmit}
          />
        ) : studio ? (
          <LiveStudio
            isExample={!!local}
            {...{
              problem,
              link,
              work,
              windows,
              agent,
              editor,
              ready,
              provider,
            }}
            clock={untimed ? '시간 제한 없음' : formatTime(remaining)}
            disabled={ready ? !canStart : blocked}
            onExit={() => setModal('exit')}
            onSubmit={ready ? start : askSubmit}
            limit={attempt.submissionLimit}
            preview={<Preview file={work.preview} />}
            repository={<Repository {...shared} problem={project} />}
          />
        ) : ready ? (
          <Desktop
            key="preparation"
            windows={preparation}
            title={problem.title}
            clock={formatTime(remaining)}
            hasError={false}
            onExit={() => setModal('exit')}
            onSubmit={start}
            onProblem={() => preparation.open('orca')}
            practice={{
              personal,
              preparing: true,
              disabled: !canStart,
              notice: '로그인 준비 시간',
            }}
            contents={{ orca: agent }}
          />
        ) : (
          <Desktop
            windows={windows}
            title={problem.title}
            hasError={false}
            onExit={() => setModal('exit')}
            onSubmit={askSubmit}
            onProblem={problemWindow}
            brief={problem}
            practice={{
              personal,
              disabled: blocked,
              notice: !connected
                ? '연결 중…'
                : dirty
                  ? '저장하지 않은 변경 사항'
                  : undefined,
            }}
            clock={formatTime(remaining)}
            contents={{
              orca: agent,
              slack: (sidebar) => (
                <StaffWindow
                  {...sidebar}
                  link={link}
                  staff={problem}
                  statement={statement}
                  openFile={shared.onOpen}
                />
              ),
              files: (sidebar) => (
                <FilesWindow
                  {...sidebar}
                  {...shared}
                  link={link}
                  limit={attempt.submissionLimit}
                  onEditor={() => windows.open('vsc')}
                />
              ),
              vsc: editor,
              browser: (
                <BrowserWindow
                  {...shared}
                  problem={project}
                  workspace={{
                    statement,
                    html: work.preview,
                    onPreview: work.previewHtml,
                    preview: <Preview file={work.preview} />,
                  }}
                />
              ),
              github: <Repository {...shared} problem={project} />,
              kakao: <KakaoTalk problem={project} />,
            }}
          />
        )}
      </div>
      {!connected && !link.blocked && (
        <div
          role="status"
          className="fixed inset-0 z-50 grid place-items-center bg-soft text-ink"
        >
          온라인 응시 환경에 연결하고 있습니다.
        </div>
      )}
      {feedback && !link.blocked && (
        <aside
          role="alert"
          className="text-cell fixed inset-x-3 top-14 z-50 mx-auto flex w-fit max-w-xl flex-wrap items-center gap-3 rounded-panel bg-ink px-4 py-3 text-on-fill"
        >
          <span>{feedback}</span>
          {notice && notice.includes('전체화면') && (
            <button
              className="underline"
              onClick={() =>
                void document.documentElement
                  .requestFullscreen?.()
                  .then(() => setNotice(''))
                  .catch(() => undefined)
              }
            >
              전체화면으로
            </button>
          )}
          {notice && (
            <button className="underline" onClick={() => setNotice('')}>
              닫기
            </button>
          )}
        </aside>
      )}
      {choosing ? (
        <Dialog login={!studio} heading="준비 시간을 연장할까요?">
          <p className="text-cell text-muted">
            한 번만 5분 더 쓸 수 있어요.
            <br />
            남은 시간 안에 선택하지 않으면 종료됩니다.
          </p>
          <span
            role="timer"
            aria-label="선택 남은 시간"
            className="text-[1.75rem] font-semibold tracking-tight text-ink tabular-nums"
          >
            {formatTime(remaining + 30000)}
          </span>
          {notice && (
            <p role="alert" className="text-cell">
              {notice}
            </p>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              className="col-start-2 row-start-1"
              disabled={busy || remaining <= -30000}
              variant="primary"
              onClick={() => void action('extend')}
            >
              5분 연장
            </Button>
            <Button
              className="col-start-1 row-start-1"
              disabled={busy}
              onClick={() => void action('abandon', { confirm: true })}
            >
              나가기
            </Button>
          </div>
        </Dialog>
      ) : link.blocked ? (
        <Dialog heading="연결이 종료됐습니다">
          <p>{notice}</p>
          <Button onClick={link.reconnect}>다시 연결</Button>
        </Dialog>
      ) : isPaused ? (
        <Dialog heading="풀이 시간이 멈췄어요">
          <p>
            {attempt.notice ||
              '연결을 확인하고 있어요. 복구되면 남은 시간부터 이어서 풀 수 있어요.'}
          </p>
        </Dialog>
      ) : null}
      {!choosing && !link.blocked && !isPaused && modal === 'discard' && (
        <Dialog heading="저장하지 않은 내용을 닫을까요?" cancel={close}>
          <p>편집기에서 변경한 내용이 사라집니다.</p>
          <div className="flex flex-wrap gap-2">
            {cancel}
            <Button
              onClick={() => {
                setModal(null);
                work.discard();
              }}
            >
              변경 사항 버리기
            </Button>
          </div>
        </Dialog>
      )}
      {!local?.preview && !choosing && modal === 'exit' && (
        <Dialog heading="작업 공간에서 나갈까요?" cancel={close}>
          <p>
            {ready && !attempt.model
              ? '준비를 종료하면 새로 응시할 수 있습니다.'
              : nativeProvider(provider)
                ? '파일을 저장하고 나갑니다. CLI 화면은 저장하지 않아요. 풀이 시간은 계속 흐르며 10분 동안 돌아오지 않으면 자동 제출됩니다.'
                : '파일과 대화를 저장하고 나갑니다. 풀이 시간은 계속 흐르며 10분 동안 돌아오지 않으면 자동 제출됩니다.'}
          </p>
          {dirty && <p>저장하지 않은 편집 내용은 보관되지 않습니다.</p>}
          <div className="flex flex-wrap gap-2">
            {!ready && (
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void action('leave')}
              >
                임시 나가기
              </Button>
            )}
            <Button disabled={busy} onClick={() => setModal('abandon')}>
              {ready && !attempt.model ? '준비 종료' : '응시 포기'}
            </Button>
            <Button variant="subtle" onClick={close}>
              취소
            </Button>
          </div>
        </Dialog>
      )}
      {local?.preview && modal === 'exit' && (
        <Dialog heading="자유 연습을 나갈까요?" cancel={close}>
          <p>이 탭의 예시 대화와 파일은 저장되지 않습니다.</p>
          <div className="flex gap-2">
            {cancel}
            <Button onClick={local.onExit}>문제로 돌아가기</Button>
          </div>
        </Dialog>
      )}
      {modal === 'abandon' && (
        <Dialog heading="응시를 포기할까요?" cancel={close}>
          <p>
            파일과 대화, 행동 기록이 삭제됩니다. 이 응시는 이어서 풀 수
            없습니다.
          </p>
          <div className="flex gap-2">
            {cancel}
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void action('abandon', { confirm: true })}
            >
              포기하고 삭제
            </Button>
          </div>
        </Dialog>
      )}
      {modal === 'oversize' && (
        <Dialog heading="제출할 파일을 줄여 주세요" cancel={close}>
          <p>
            전체 {formatBytes(attempt.submissionLimit)}, 파일당 100MB까지 제출할
            수 있어요. 마감되면 한도 안에 저장된 마지막 사본을 사용합니다.
          </p>
          <Button
            onClick={() => {
              close();
              windows.open('files');
            }}
          >
            파일 크기 확인
          </Button>
        </Dialog>
      )}
      {(modal === 'submit' || modal === 'warning') && (
        <Dialog heading="저장한 파일을 제출할까요?" cancel={close}>
          <p>
            작업 폴더에 저장된 파일 {link.files.length}개 · {formatBytes(bytes)}
          </p>
          <p>
            {local?.preview
              ? '이 탭에서 연습 결과만 확인합니다. 서버에는 제출하지 않습니다.'
              : warning || '제출하면 파일과 대화를 더 이상 수정할 수 없습니다.'}
          </p>
          {dirty && (
            <p>편집기에서 아직 저장하지 않은 변경 사항은 제출되지 않습니다.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {cancel}
            <Button
              disabled={busy}
              variant="primary"
              onClick={() => void submit(flags)}
            >
              {busy
                ? '확인 중…'
                : flags.stopActiveRun
                  ? '작업 중단 후 제출'
                  : flags.confirmWarnings && modal === 'warning'
                    ? '그대로 제출'
                    : '제출하기'}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
