'use client';

import './ade.css';
import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { z } from 'zod';
import { setDeadline } from '../../proctoring/deadline';
import { TrialIdleWarning, useTrialAutosave } from './trial-activity';
import type { PracticeLink } from '../practice/use-practice-link';
import {
  type Column,
  type Conversation,
  ConversationContext,
  type Draft,
  emptyDraft,
  type MergeChoices,
  type LeftView,
  type Question,
  type OpenChat,
  type RightView,
  type Work,
  WorkContext,
} from './ade-context';
import type { AdeWorkspaceProps } from './ade-workspace';
import { TextButton } from './buttons';
import { Columns } from './columns';
import { Dialog } from './dialog';
import { parseChangeKey, parseFileKey } from './file-key';
import { MAIN } from './git-state';
import { Header } from './header';
import {
  activeTab,
  createLayout,
  findPane,
  mainSession,
  MIN_SPLIT_HEIGHT,
  parseLayout,
  placePanes,
  reduceLayout,
  type Tab,
  tabKey,
} from './layout';
import { Notice } from './notice';
import { isDirty } from './open-files';
import { Questions } from './questions';
import type { SessionsState } from './sessions-state';
import { useSettings } from './settings';
import { clearStepDetails, receiveStepDetail } from './step-details';
import { TipLayer } from './tip-layer';
import { useAttemptActions } from './use-attempt-actions';
import { useGit } from './use-git';
import { checkDeliverables, filesToSubmit } from './deliverables';
import { listStaff } from './staff';
import { previewTree } from './preview-state';
import { useNotes } from './use-notes';
import { usePreview } from './use-preview';
import { useStaff } from './use-staff';
import { useOpenFiles } from './use-open-files';
import { useScreenEvidence } from './use-screen-evidence';
import { useShells } from './use-shells';
import { useTreeLists } from './use-tree-lists';

const undoneSchema = z.object({
  type: z.literal('chat.undone'),
  kept: z.array(z.string()),
});
const wrappedSchema = z.object({
  type: z.literal('session.event'),
  event: undoneSchema,
});

interface AdeScreenProps extends AdeWorkspaceProps {
  readonly link: PracticeLink;
  readonly state: SessionsState;
  readonly listener: RefObject<((packet: unknown) => void) | null>;
  /** 화면이 뜨기 전에 온 작업 공간의 상태 */
  readonly early: RefObject<unknown>;
}

export function AdeScreen({
  problem,
  attempt,
  adopt,
  offset,
  serverNotice,
  link,
  state: { sessions, features },
  listener,
  early,
}: AdeScreenProps) {
  const { send, current, connected, notice, setNotice } = link;
  const { settings, theme, change: changeSettings } = useSettings();
  const isTrial = !!attempt.trial;
  const savedViewId = isTrial ? undefined : attempt.attemptId;
  useEffect(() => clearStepDetails, []);
  const notes = useNotes(savedViewId, send);
  const { receive: receiveNotes } = notes;
  const preview = usePreview(send, connected);
  const { receive: receivePreview } = preview;
  const brief = attempt.pinnedProblem;
  const staff = useMemo(
    () => listStaff(brief?.staff, problem.client),
    [brief?.staff, problem.client],
  );
  const hasChat = staff.length > 0;
  const attemptActions = useAttemptActions(attempt, adopt, setNotice);
  const layoutKey = savedViewId && 'sphinx.studio.layout.' + savedViewId;
  const [layout, dispatch] = useReducer(
    reduceLayout,
    layoutKey,
    (key) =>
      parseLayout(key ? sessionStorage.getItem(key) : null) ??
      createLayout([mainSession]),
  );
  useEffect(() => {
    if (layoutKey) sessionStorage.setItem(layoutKey, JSON.stringify(layout));
  }, [layoutKey, layout]);
  const [column, setColumn] = useState<Column>('center');
  const [left, setLeft] = useState<LeftView>('problem');
  const [right, setRight] = useState<RightView>(hasChat ? 'chat' : 'files');
  // 물어볼 사람이 한 명이면 목록을 거치지 않는다.
  const [chat, setChat] = useState<OpenChat | null>(() =>
    staff.length === 1 ? { person: staff[0].id } : null,
  );
  const [folded, setFolded] = useState({ left: false, right: false });
  const [drafts, setDrafts] = useState<Readonly<Record<string, Draft>>>(
    (): Record<string, Draft> =>
      problem.codexDraft
        ? { main: { ...emptyDraft, text: problem.codexDraft } }
        : {},
  );
  const [question, ask] = useState<Question | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const can = useCallback(
    (feature: string) =>
      !(isTrial && feature === 'approval') && features.includes(feature),
    [features, isTrial],
  );

  /* 시간 */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const stoppedAt = attempt.pausedAt
    ? Date.parse(attempt.pausedAt)
    : current.state === 'PAUSED'
      ? current.pausedSince
      : undefined;
  const isPaused = stoppedAt !== undefined;
  const until = attempt.deadlineAt ? Date.parse(attempt.deadlineAt) : null;
  const remaining = until === null ? null : until - (stoppedAt ?? now + offset);
  // 감독 연결이 끊겨 화면을 가려도 남은 시간을 보여 준다.
  useEffect(() => {
    setDeadline(until !== null && !isPaused ? until - offset : null);
    return () => setDeadline(null);
  }, [until, isPaused, offset]);
  const isOver = remaining !== null && remaining <= 0;
  const isBlocked = !connected || attemptActions.isBusy || isPaused || isOver;
  useScreenEvidence(send, setNotice, isTrial);

  /* Git */
  const git = useGit(send, connected);
  const { receive: receiveGit, state: gitState } = git;
  const { lists, receive: receiveList } = useTreeLists({
    send,
    main: link.files,
    git: gitState,
    isConnected: connected,
  });
  const [mergeChoices, setMergeChoices] = useState<
    Readonly<Record<string, MergeChoices>>
  >({});
  const changeMergeChoices = useCallback<Work['changeMergeChoices']>(
    (branch, change) =>
      setMergeChoices((all) => ({
        ...all,
        [branch]: change(all[branch] ?? {}),
      })),
    [],
  );

  /* 파일 */
  const visible = useMemo(
    () =>
      [...placePanes(layout).panes.keys()].flatMap((id) => {
        const tab = activeTab(findPane(layout, id));
        return tab?.kind === 'file' ? [tab.id] : [];
      }),
    [layout],
  );
  const removedRef = useRef<(path: string) => void>(() => undefined);
  const onRemoved = useCallback((path: string) => removedRef.current(path), []);
  const {
    files,
    actions: fileActions,
    receive: receiveFile,
  } = useOpenFiles({
    send,
    lists,
    visible,
    isConnected: connected,
    onRemoved,
  });
  useEffect(() => {
    removedRef.current = (path) => {
      // AI나 터미널이 지운 파일은 닫되, 저장하지 않은 내용은 남긴다.
      if (!isDirty(files[path])) {
        dispatch({ type: 'close', key: tabKey({ kind: 'file', id: path }) });
        fileActions.forget(path);
      }
    };
  });
  const hasUnsaved = Object.values(files).some(isDirty);
  useTrialAutosave(isTrial && !isBlocked && hasUnsaved, files, fileActions);
  useEffect(() => {
    if (!hasUnsaved) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  /* 터미널 */
  const shells = useShells({
    send,
    hasMany: can('shells'),
    theme,
    scale: Number(settings.code),
  });
  const { receive: receiveShell } = shells;

  /* 세션 */
  const changeDraft = useCallback(
    (session: string, change: (draft: Draft) => Draft) =>
      setDrafts((all) => ({
        ...all,
        [session]: change(all[session] ?? emptyDraft),
      })),
    [],
  );
  const shown = activeTab(findPane(layout, layout.focus));
  const lastSession = useRef('main');
  if (shown?.kind === 'session') {
    lastSession.current = shown.id;
  }
  const currentSession = sessions.some(({ id }) => id === lastSession.current)
    ? lastSession.current
    : (sessions.at(0)?.id ?? 'main');

  // 서버가 알려 준 목록에 없는 세션과 터미널의 탭을 닫는다. 파일은 읽을 때 확인한다.
  const isListed = useRef(false);
  useEffect(() => {
    listener.current = (packet) => {
      receiveFile(packet);
      receiveShell(packet);
      receiveGit(packet);
      receiveList(packet);
      receiveNotes(packet);
      receivePreview(packet);
      receiveStepDetail(packet);
      const undone = readUndone(packet);
      if (undone) {
        setNotice(
          undone.kept.length
            ? `대화를 되돌렸습니다. 그 뒤에 달라진 파일 ${undone.kept.length}개는 그대로 두었습니다: ${undone.kept.join(', ')}`
            : '',
        );
      }
    };
    return () => {
      listener.current = null;
    };
  }, [
    listener,
    receiveFile,
    receiveShell,
    receiveGit,
    receiveList,
    receiveNotes,
    receivePreview,
    setNotice,
  ]);

  useEffect(() => receiveNotes(early.current), [early, receiveNotes]);

  /* 보는 탭의 워크트리를 오른쪽 칸이 따라간다. */
  const { find: findShell } = shells;
  const treeOf = useCallback(
    (tab: Tab): string => {
      switch (tab.kind) {
        case 'start':
          return tab.tree;
        case 'session':
          return sessions.find(({ id }) => id === tab.id)?.tree ?? MAIN;
        case 'file':
          return parseFileKey(tab.id).tree;
        case 'change':
          return parseChangeKey(tab.id).tree;
        case 'preview':
          return previewTree(tab.id);
        case 'terminal':
          return findShell(tab.id)?.tree ?? MAIN;
        case 'merge':
          return (
            gitState?.trees.find((item) => item.branch === tab.id)?.id ?? MAIN
          );
        case 'problem':
          return MAIN;
        default:
          throw new Error(`처리하지 않은 탭: ${tab satisfies never}`);
      }
    },
    [sessions, findShell, gitState],
  );
  const [chosenTree, showTree] = useState(MAIN);
  const followed = shown ? treeOf(shown) : MAIN;
  const shownKey = shown ? tabKey(shown) : '';
  useEffect(() => showTree(followed), [followed, shownKey]);
  const tree =
    chosenTree === MAIN || gitState?.trees.some(({ id }) => id === chosenTree)
      ? chosenTree
      : MAIN;
  useEffect(() => {
    if (!connected) {
      isListed.current = false;
      return;
    }
    if (isListed.current) {
      return;
    }
    isListed.current = true;
    dispatch({
      type: 'keep',
      isKept: (tab) =>
        tab.kind === 'session'
          ? sessions.some(({ id }) => id === tab.id)
          : tab.kind === 'terminal'
            ? shells.items.some(({ id }) => id === tab.id)
            : true,
    });
  }, [connected, sessions, shells.items]);

  /* 담당자와 제출물 */
  const isChatShown =
    right === 'chat' && !folded.right && (column === 'right' || !isNarrow());
  const talks = useStaff(
    savedViewId,
    staff,
    link,
    connected && isChatShown ? (chat?.person ?? null) : null,
  );
  const conversation = useMemo(
    (): Conversation => ({
      link,
      sessions,
      talks,
      unread: talks.reduce((sum, talk) => sum + talk.unread, 0),
    }),
    [link, sessions, talks],
  );
  const submission = useMemo(
    () => filesToSubmit(git.state, lists),
    [git.state, lists],
  );
  const deliverables = useMemo(
    () =>
      checkDeliverables(
        brief?.deliverables ?? [],
        submission.files,
        submission.touched,
      ),
    [brief?.deliverables, submission],
  );

  /* 여는 것 */
  const openFile = useCallback(
    (path: string, isFromChat = false) => {
      fileActions.read(path);
      dispatch({
        type: 'open',
        tab: { kind: 'file', id: path },
        fromChat: isFromChat,
      });
      setColumn('center');
    },
    [fileActions],
  );
  const openTerminal = useCallback(
    (pane?: string, place?: string): string => {
      const only = can('shells') ? undefined : shells.items.at(0);
      const id = only?.id ?? shells.open(place ?? tree);
      const tab: Tab = { kind: 'terminal', id };
      const canSplit =
        !isNarrow() && (stage.current?.clientHeight ?? 0) >= MIN_SPLIT_HEIGHT;
      dispatch(
        pane
          ? { type: 'open', tab, pane }
          : { type: 'open-below', tab, canSplit },
      );
      setColumn('center');
      // 탭이 그려진 뒤에 입력 자리를 옮긴다.
      setTimeout(() => shells.host(id).focus(), 60);
      return id;
    },
    [can, shells, tree],
  );
  const runInTerminal = useCallback(
    (command: string, place: string) =>
      shells.run(openTerminal(undefined, place), command),
    [shells, openTerminal],
  );
  const openSession = useCallback((id: string, pane?: string) => {
    dispatch({ type: 'open', tab: { kind: 'session', id }, pane });
    setColumn('center');
    focusComposer(id);
  }, []);
  const createSession = useCallback<Work['createSession']>(
    ({ pane, from, title, tree: place } = {}) => {
      const id = crypto.randomUUID();
      if (
        send({ type: 'session.create', data: { id, from, title, tree: place } })
      ) {
        creating.current = { id, pane };
      }
    },
    [send],
  );
  // 서버가 만든 다음에 탭을 연다. 만들지 못하면 빈 탭이 남지 않는다.
  const creating = useRef<{
    readonly id: string;
    readonly pane?: string;
  } | null>(null);
  useEffect(() => {
    const made = creating.current;
    if (made && sessions.some(({ id }) => id === made.id)) {
      creating.current = null;
      openSession(made.id, made.pane);
    }
  }, [sessions, openSession]);
  const closeTab = useCallback(
    (tab: Tab) => {
      if (tab.kind === 'file' && isDirty(files[tab.id])) {
        ask({ type: 'close-file', path: tab.id });
        return;
      }
      if (tab.kind === 'terminal') {
        // 실행 중인 명령을 모르는 채로 끊지 않는다.
        if ((shells.find(tab.id)?.command ?? null) !== null) {
          ask({ type: 'close-terminal', id: tab.id });
          return;
        }
        shells.close(tab.id);
      }
      dispatch({ type: 'close', key: tabKey(tab) });
      if (tab.kind === 'file') {
        fileActions.forget(tab.id);
      }
    },
    [files, fileActions, shells],
  );
  const showRight = useCallback(
    (view: RightView) => {
      setRight(view);
      setFolded((sides) => ({ ...sides, right: false }));
      setColumn((showing) => (isNarrow() ? 'right' : showing));
      if (view === 'chat') {
        send({ type: 'web.action', data: { action: 'staff.open' } });
      }
    },
    [send],
  );
  const openChat = useCallback(
    (person: string | null, line?: number) => {
      setChat(person === null ? null : { person, line });
      showRight('chat');
    },
    [showRight],
  );
  const toggleSide = useCallback(
    (side: 'left' | 'right') =>
      setFolded((sides) => ({ ...sides, [side]: !sides[side] })),
    [],
  );

  const work = useMemo(
    (): Work => ({
      problem,
      attempt,
      send,
      can,
      isBlocked,
      layout,
      dispatch,
      lists,
      files,
      fileActions,
      openFile,
      openTerminal,
      runInTerminal,
      preview,
      git,
      tree,
      showTree,
      treeOf,
      mergeChoices,
      changeMergeChoices,
      shells,
      openSession,
      createSession,
      closeTab,
      ask,
      notes,
      hasChat,
      chat,
      openChat,
      deliverables,
      submitTree: submission.tree,
      drafts,
      changeDraft,
      currentSession,
      left,
      showLeft: setLeft,
      right,
      showRight,
      folded,
      toggleSide,
      settings,
      theme,
      changeSettings,
    }),
    [
      problem,
      attempt,
      send,
      can,
      isBlocked,
      layout,
      lists,
      files,
      fileActions,
      openFile,
      openTerminal,
      runInTerminal,
      preview,
      git,
      tree,
      treeOf,
      mergeChoices,
      changeMergeChoices,
      shells,
      openSession,
      createSession,
      closeTab,
      notes,
      hasChat,
      chat,
      openChat,
      deliverables,
      submission.tree,
      drafts,
      changeDraft,
      currentSession,
      left,
      right,
      showRight,
      folded,
      toggleSide,
      settings,
      theme,
      changeSettings,
    ],
  );

  /* 단축키 */
  const cameFrom = useRef<Tab | null>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || question) {
        return;
      }
      const pane = findPane(layout, layout.focus);
      const tab = activeTab(pane);
      if (event.code === 'Backslash') {
        event.preventDefault();
        stage.current
          ?.querySelector<HTMLButtonElement>(
            `[data-pane="${pane.id}"] [data-split="${event.shiftKey ? 'column' : 'row'}"]:enabled`,
          )
          ?.click();
      } else if (event.shiftKey) {
        return;
      } else if (event.code === 'KeyB' && !isNarrow()) {
        event.preventDefault();
        toggleSide('left');
      } else if (event.code === 'KeyS') {
        event.preventDefault();
        if (tab?.kind === 'file' && !isBlocked) {
          fileActions.save(tab.id);
        }
      } else if (event.code === 'KeyJ') {
        // 터미널로 갔다가 다시 누르면 보던 탭으로 돌아온다.
        event.preventDefault();
        if (tab?.kind === 'terminal') {
          const back = cameFrom.current ?? mainSession;
          dispatch({ type: 'open', tab: back });
          if (back.kind === 'session') {
            focusComposer(back.id);
          }
          return;
        }
        cameFrom.current = tab ?? null;
        const last = shells.items.at(-1);
        if (last) {
          dispatch({
            type: 'open-below',
            tab: { kind: 'terminal', id: last.id },
            canSplit: !isNarrow(),
          });
          setTimeout(() => shells.host(last.id).focus(), 60);
        } else {
          openTerminal();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    layout,
    question,
    isBlocked,
    fileActions,
    openTerminal,
    toggleSide,
    shells,
  ]);

  // 크기를 바꾸면 이 아래의 모든 글자가 따라 바뀐다.
  const scales: CSSProperties & Record<'--ade-text' | '--ade-code', string> = {
    '--ade-text': settings.text,
    '--ade-code': settings.code,
  };
  return (
    <WorkContext value={work}>
      <ConversationContext value={conversation}>
        <div
          data-ade=""
          data-theme={theme}
          style={scales}
          className="h-dvh overflow-hidden bg-(--ade-bg) text-(length:--ade-l) leading-[1.6] font-[400] tracking-normal text-(--ade-ink)"
          // 입력창 밖에 놓은 파일을 브라우저가 열어 풀이 화면을 떠나는 일을 막는다.
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
            }
          }}
          onDrop={(event) => event.preventDefault()}
        >
          <div
            className="flex h-full flex-col"
            inert={!connected || link.blocked}
          >
            <Header
              remaining={remaining}
              column={column}
              onColumn={setColumn}
            />
            {attempt.trial &&
              connected &&
              !isPaused &&
              !sessions.some(
                (session) => session.active && !session.permissions.length,
              ) && (
                <TrialIdleWarning
                  attempt={attempt}
                  now={now + offset}
                  adopt={adopt}
                />
              )}
            <Columns ref={stage} column={column} />
          </div>
          <Notice
            text={
              serverNotice || notice || attempt.notice || link.warnings.at(0)
            }
            canClose={!!notice}
            onClose={() => setNotice('')}
          />
          {link.blocked ? (
            <Dialog
              title="연결이 종료됐습니다"
              actions={
                <TextButton look="solid" isLarge onClick={link.reconnect}>
                  다시 연결
                </TextButton>
              }
            >
              <p>{notice}</p>
            </Dialog>
          ) : isPaused ? (
            <Dialog title="풀이 시간이 멈췄어요">
              <p>
                {attempt.notice ||
                  '연결을 확인하고 있어요. 복구되면 남은 시간부터 이어서 풀 수 있어요.'}
              </p>
            </Dialog>
          ) : !connected ? (
            <div
              role="status"
              className="fixed inset-x-0 bottom-6 z-20 mx-auto w-fit rounded-[10px] bg-(--ade-solid) px-4 py-2.5 text-(length:--ade-m) text-(--ade-on-solid)"
            >
              작업 환경에 연결하고 있습니다. 연결될 때까지 입력할 수 없습니다.
              {isTrial &&
                ' 연결이 10분 동안 끊기면 작업을 저장하고 작업 공간을 닫아요. 풀이 시간은 계속 흘러요.'}
            </div>
          ) : (
            question && (
              <Questions
                question={question}
                actions={attemptActions}
                onClose={() => ask(null)}
              />
            )
          )}
          <TipLayer />
        </div>
      </ConversationContext>
    </WorkContext>
  );
}

/** 세 칸을 나란히 둘 수 없어 하나씩 보이는 폭인지 */
function isNarrow(): boolean {
  return window.innerWidth <= 1040;
}

/** 탭이 그려진 뒤에 그 세션의 입력창으로 초점을 옮긴다. */
function focusComposer(session: string): void {
  setTimeout(
    () =>
      document
        .querySelector<HTMLElement>(`[data-composer="${session}"]`)
        ?.focus(),
    60,
  );
}

function readUndone(
  packet: unknown,
): { readonly kept: readonly string[] } | null {
  const outer = undoneSchema.safeParse(packet);
  const inner = wrappedSchema.safeParse(packet);
  return outer.data ?? inner.data?.event ?? null;
}
