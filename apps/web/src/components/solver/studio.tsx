import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Columns2,
  Files,
  History,
  PanelLeftOpen,
  PanelLeftClose,
  Rows2,
  Search,
  Settings,
  Square,
} from 'lucide-react';
import { RemoteWindow, type RemoteControls } from './remote-window';
import { Desktop } from './desktop';
import { useWindows } from './mac-desktop/use-windows';
import {
  getAnswerFile,
  TASK,
  STATEMENT,
  getFiles,
  changeText,
  createChat,
  getContacts,
  updateChat,
  type WorkFile,
  type Problem,
  type Chat,
  type Source,
  type Studio,
} from './solver';
import { ContactDialog, PromptConversation } from './conversations';
import { Divider, DropPreview, useFileDrag } from './panes';
import { isStacked, oppositeEdge, type Edge } from './split';
import { Editor, SidePanel, type Panel } from './files';
import { ProjectFiles } from './project-files';
import { CodeWindow } from './code-window';
import { AgentWindow, BrowserWindow, Repository } from './project-apps';
import { KakaoTalk } from './kakao-talk';
import styles from './studio.module.css';

function Person() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <circle cx="12" cy="6.45" r="4.55" />
      <path d="M8 12.25c2.25 2.04 5.75 2.04 8 0 2.16 1.17 3.55 2.99 4.04 5.12l.47 2.06A2.1 2.1 0 0 1 18.46 22H5.54a2.1 2.1 0 0 1-2.05-2.57l.47-2.06C4.45 15.24 5.84 13.42 8 12.25Z" />
    </svg>
  );
}
const TOOLS = [
  { name: '탐색기', icon: Files },
  { name: '검색', icon: Search },
  { name: '세션 기록', icon: History },
  { name: '담당자 대화', icon: Person },
  { name: '설정', icon: Settings },
] as const;
const LAYOUTS = [
  { label: '대화만 보기', edge: null, icon: Square },
  { label: '좌우 분할', edge: 'right', icon: Columns2 },
  { label: '상하 분할', edge: 'bottom', icon: Rows2 },
] as const;

type PromptStudioProps = {
  readonly remote?: RemoteControls;
  readonly problem: Problem;
  readonly studio: Studio;
  readonly clock: string | null;
  readonly hasError: boolean;
  readonly onSave: (studio: Studio) => void;
  readonly onSubmit: () => void;
  readonly onExit?: () => void;
};
export function PromptStudio({
  remote,
  problem,
  studio,
  clock,
  hasError,
  onSave,
  onSubmit,
  onExit,
}: PromptStudioProps) {
  const windows = useWindows(problem.practice ? 'vsc' : undefined);
  const remoteApp = remote?.session?.provider === 'claude' ? 'claude' : 'codex';
  useEffect(() => {
    if (
      remote?.session &&
      !windows.stack.includes(remoteApp) &&
      !windows.minimized.includes(remoteApp)
    )
      remote.stop();
  }, [remote, remoteApp, windows.stack, windows.minimized]);
  const answer = getAnswerFile(problem, studio.files);
  const [contact, setContact] = useState<Source | null>(null);
  const [panel, setPanel] = useState<Panel | null>(() =>
    typeof window !== 'undefined' && window.innerWidth < 520 ? null : '탐색기',
  );
  const [target, setTarget] = useState<number>();
  const [tabs, setTabs] = useState<string[]>(() => [
    ...(problem.practice ? [STATEMENT] : []),
    ...(answer ? [answer] : []),
  ]);
  const [selected, setSelected] = useState(tabs[0] ?? STATEMENT);
  const contacts = getContacts(problem);
  const person =
    contacts.find((c) => c.person === contact?.person) ?? contacts[0];
  const files = getFiles(problem, studio);
  function openCode(name: string) {
    setTabs((previous) =>
      previous.includes(name) ? previous : [...previous, name],
    );
    setSelected(name);
    windows.open('vsc');
  }
  function createCodeFile(name: string) {
    onSave({ ...studio, files: [...studio.files, { name, text: '' }] });
    openCode(name);
  }
  function openContact(name: string, index = -1, session = studio.active) {
    setTarget(session);
    setContact({ person: name, index });
    windows.open('slack');
  }
  function quote(source: Source) {
    const active =
      target !== undefined && studio.chats[target] ? target : studio.active;
    setTarget(undefined);
    onSave(updateChat({ ...studio, active }, { source }));
    windows.open('orca');
  }
  function copyChat(chat: Chat) {
    onSave({
      ...studio,
      active: studio.chats.length,
      chats: [...studio.chats, chat],
    });
    windows.open('orca');
  }
  function editFile(change: WorkFile) {
    onSave(changeText(studio, change));
  }
  const shared = {
    files,
    onOpen: openCode,
    onCreate: createCodeFile,
    editable: studio.files,
  };
  return (
    <Desktop
      windows={windows}
      clock={clock}
      title={problem.title}
      onExit={onExit}
      onProblem={() => openCode(STATEMENT)}
      onSubmit={onSubmit}
      hasError={hasError}
      contents={{
        files: (sidebar) => (
          <ProjectFiles
            {...sidebar}
            {...shared}
            onEditor={() => openCode(selected || answer || STATEMENT)}
          />
        ),
        vsc: (
          <CodeWindow
            {...shared}
            active={windows.active === 'vsc'}
            hasError={hasError}
            tabs={tabs}
            onEdit={editFile}
            selected={selected}
            onGit={() => windows.open('github')}
            onCloseTab={(name) => {
              const next = tabs.filter((tab) => tab !== name);
              setTabs(next);
              if (name === selected)
                setSelected(
                  next[Math.min(tabs.indexOf(name), next.length - 1)] ?? '',
                );
            }}
          />
        ),
        orca: (
          <Orca
            {...{
              problem,
              studio,
              hasError,
              onSave,
              files,
              contacts,
              panel,
              setPanel,
              openCode,
              openContact,
              editFile,
            }}
            active={windows.active === 'orca'}
            onReset={windows.reset}
          />
        ),
        slack: (sidebar) => (
          <ContactDialog
            {...sidebar}
            key={person.person + '-' + contact?.index}
            contact={person}
            origin={contact?.index ?? -1}
            studio={studio}
            onChange={onSave}
            onArchive={() => {
              setPanel('담당자 대화');
              windows.open('orca');
            }}
            onQuote={quote}
            messenger={{
              contacts,
              task: problem.practice
                ? '공개된 문제 설명과 점검 항목을 참고하세요.'
                : TASK,
              openFile: openCode,
              onSelect: (name) => openContact(name, -1, target),
            }}
          />
        ),
        browser: <BrowserWindow problem={problem} {...shared} />,
        github: <Repository problem={problem} {...shared} />,
        kakao: <KakaoTalk problem={problem} />,
        codex: remote ? (
          <RemoteWindow app="codex" remote={remote} />
        ) : (
          <AgentWindow
            agent="codex"
            answer={answer}
            problem={problem}
            onOpen={openCode}
            onCopy={copyChat}
          />
        ),
        claude: remote ? (
          <RemoteWindow app="claude" remote={remote} />
        ) : (
          <AgentWindow
            agent="claude"
            answer={answer}
            problem={problem}
            onOpen={openCode}
            onCopy={copyChat}
          />
        ),
      }}
    />
  );
}

type OrcaProps = Pick<
  PromptStudioProps,
  'problem' | 'studio' | 'hasError' | 'onSave'
> & {
  readonly active: boolean;
  readonly files: WorkFile[];
  readonly contacts: ReturnType<typeof getContacts>;
  readonly panel: Panel | null;
  readonly setPanel: (panel: Panel | null) => void;
  readonly openCode: (name: string) => void;
  readonly openContact: (
    name: string,
    index?: number,
    session?: number,
  ) => void;
  readonly editFile: (change: WorkFile) => void;
  readonly onReset: () => void;
};

function Orca({
  problem,
  studio,
  hasError,
  onSave,
  active,
  files,
  contacts,
  panel,
  setPanel,
  openCode,
  openContact,
  editFile,
  onReset,
}: OrcaProps) {
  const [second, setSecond] = useState<number | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const secondRef = useRef<HTMLTextAreaElement>(null);
  const layout = useOrcaLayout(active, panel, setPanel, (side) => {
    if (!side) {
      setSecond(null);
      promptRef.current?.focus({ preventScroll: true });
    }
  });
  const {
    surfaceRef,
    small,
    placement,
    overlay,
    changeLayout,
    setRatio,
    edge,
    setEdge,
    width,
    flip,
  } = layout;
  const file =
    files.find((entry) => entry.name === studio.opened.at(-1)) ??
    files.find(
      (entry) => entry.name === getAnswerFile(problem, studio.files),
    ) ??
    files[0];
  const secondary = second === studio.active ? null : second;
  const { drag, fileButton } = useFileDrag(
    surfaceRef,
    small,
    (name, side, index) => {
      if (index !== undefined) {
        if (index === studio.active) {
          const other =
            secondary ?? studio.chats.findIndex((_, i) => i !== index);
          if (other < 0) return;
          onSave({ ...studio, active: other });
        }
        setSecond(index);
        changeLayout(side);
      } else {
        openFile(name, studio, side);
        setRatio(50);
      }
    },
  );
  function openFile(name: string, next = studio, side: Edge = edge ?? 'right') {
    if (width < 720) setPanel(null);
    setSecond(null);
    setEdge(side);
    if (!edge) setRatio(50);
    onSave({ ...next, opened: [name] });
  }
  function select(active: number) {
    if (active === secondary) setSecond(studio.active);
    onSave({ ...studio, active });
    if (overlay) setPanel(null);
    requestAnimationFrame(() =>
      promptRef.current?.focus({ preventScroll: true }),
    );
  }
  function add() {
    onSave({
      ...studio,
      chats: [...studio.chats, createChat()],
      active: studio.chats.length,
    });
    if (overlay) setPanel(null);
    requestAnimationFrame(() =>
      promptRef.current?.focus({ preventScroll: true }),
    );
  }
  function chatPane(index: number, isSecondary: boolean) {
    function restore(next: Studio) {
      return isSecondary ? { ...next, active: studio.active } : next;
    }
    return (
      <PromptConversation
        secondary={
          isSecondary
            ? {
                onClose: () => changeLayout(null),
                onFlip: flip,
                drag: fileButton,
              }
            : undefined
        }
        onAdd={panel === '탐색기' ? undefined : add}
        inputRef={isSecondary ? secondRef : promptRef}
        problem={problem}
        contacts={contacts}
        files={files}
        studio={isSecondary ? { ...studio, active: index } : studio}
        isStatementOpen={
          !!placement && secondary === null && file.name === STATEMENT
        }
        onChange={(next) => onSave(restore(next))}
        openFile={(name, next) => openFile(name, next ? restore(next) : studio)}
        openContact={(name, turn) => openContact(name, turn, index)}
      />
    );
  }
  return (
    <OrcaFrame
      layout={layout}
      drag={drag}
      sidebar={
        panel && (
          <SidePanel
            key={panel}
            hasSampleAnswer={!problem.practice}
            {...{
              panel,
              studio,
              files,
              contacts,
              fileButton,
              onAdd: add,
              onReset,
              openFile,
              openContact,
              onSelect: select,
            }}
            selected={placement && secondary === null ? file.name : undefined}
            onTheme={layout.toggleTheme}
            onCreate={(name) =>
              openFile(name, {
                ...studio,
                files: [...studio.files, { name, text: '' }],
              })
            }
          />
        )
      }
      secondary={
        secondary !== null ? (
          chatPane(secondary, true)
        ) : (
          <Editor
            key={file.name}
            hasSampleAnswer={!problem.practice}
            canEdit={studio.files.includes(file)}
            {...{ file, hasError, fileButton, onFlip: flip }}
            onEdit={(text) => editFile({ name: file.name, text })}
            onBack={() => changeLayout(null)}
            onOpenEditor={() => openCode(file.name)}
            onAttach={(attachment) => {
              onSave(updateChat(studio, { attachment }));
              promptRef.current?.focus();
            }}
          />
        )
      }
    >
      {chatPane(studio.active, false)}
    </OrcaFrame>
  );
}

export function useOrcaLayout(
  active: boolean,
  panel: Panel | null,
  setPanel: (panel: Panel | null) => void,
  onLayout: (side: Edge | null) => void,
) {
  const [edge, setEdge] = useState<Edge | null>(null);
  const [ratio, setRatio] = useState(50);
  const [width, setWidth] = useState(800);
  const [theme, setTheme] = useState<'dark' | 'light'>();
  const wrapRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const previousPanelRef = useRef<Panel>('탐색기');
  const small = width < 490;
  const placement = small && edge && !isStacked(edge) ? 'bottom' : edge;
  const overlay = small || (!!placement && width < 720);
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);
  function toggle(next?: Panel) {
    if (panel) previousPanelRef.current = panel;
    setPanel(
      next
        ? panel === next
          ? null
          : next
        : panel
          ? null
          : previousPanelRef.current,
    );
  }
  function changeLayout(side: Edge | null) {
    setRatio(50);
    setEdge(side);
    if (side && width < 720) setPanel(null);
    onLayout(side);
  }
  function toggleTheme() {
    const dark = theme
      ? theme === 'dark'
      : window.matchMedia('(prefers-color-scheme:dark)').matches;
    setTheme(dark ? 'light' : 'dark');
  }
  useEffect(() => {
    if (!active) return;
    function keydown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector('dialog[open]')
      )
        return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (key === 'b') {
          event.preventDefault();
          toggle();
        }
        if (key === 'p' || (event.shiftKey && key === 'f')) {
          event.preventDefault();
          setPanel('검색');
        }
      }
      if (key === 'escape') {
        if (overlay && panel) setPanel(null);
        else if (placement) changeLayout(null);
        else setPanel(null);
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [active, panel, placement, overlay]);
  function flip() {
    if (placement) setEdge(oppositeEdge(placement));
  }
  return {
    wrapRef,
    surfaceRef,
    panel,
    toggle,
    setPanel,
    small,
    placement,
    overlay,
    theme,
    changeLayout,
    ratio,
    setRatio,
    edge,
    setEdge,
    width,
    flip,
    toggleTheme,
  };
}

export function OrcaFrame({
  layout,
  drag,
  sidebar,
  children,
  secondary,
}: {
  readonly layout: ReturnType<typeof useOrcaLayout>;
  readonly drag: ReturnType<typeof useFileDrag>['drag'];
  readonly sidebar: ReactNode;
  readonly children: ReactNode;
  readonly secondary: ReactNode;
}) {
  const {
    wrapRef,
    surfaceRef,
    panel,
    toggle,
    setPanel,
    small,
    placement,
    overlay,
    theme,
    changeLayout,
    ratio,
    setRatio,
  } = layout;
  const surfaceStyle: CSSProperties & { '--split-grow': number } = {
    '--split-grow': ratio / (100 - ratio),
  };
  return (
    <div className={styles.studio} data-dragging={!!drag} data-theme={theme}>
      <div className={styles.layouts} role="group" aria-label="화면 배치">
        {LAYOUTS.map(({ icon: Icon, edge: side, label }) => (
          <button
            key={label}
            title={label}
            aria-label={label}
            hidden={small && side === 'right'}
            aria-pressed={
              side && placement
                ? isStacked(side) === isStacked(placement)
                : side === placement
            }
            onClick={() => changeLayout(side)}
          >
            <Icon size={16} />
          </button>
        ))}
      </div>
      <div className={styles.desk} ref={wrapRef} data-overlay={overlay}>
        <div className={styles.rail} role="group" aria-label="Orca 도구">
          <button
            onClick={() => toggle()}
            aria-controls="solver-sidebar"
            aria-expanded={!!panel}
            aria-label={panel ? '사이드 패널 접기' : '사이드 패널 열기'}
            title="사이드 패널 전환 (⌘/Ctrl B)"
          >
            {panel ? <PanelLeftClose /> : <PanelLeftOpen />}
          </button>
          {TOOLS.map(({ name, icon: Icon }) => (
            <button
              key={name}
              title={name}
              aria-label={name}
              aria-pressed={panel === name}
              onClick={() => toggle(name)}
            >
              <Icon />
            </button>
          ))}
        </div>
        <aside
          id="solver-sidebar"
          hidden={!panel}
          aria-label={panel ?? '사이드 패널'}
          className={styles.side}
        >
          {sidebar}
        </aside>
        {panel && overlay && (
          <button
            className={styles.scrim}
            aria-label="패널 닫기"
            onClick={() => setPanel(null)}
          />
        )}
        <div
          className={styles.surface + ' yl-sheet'}
          ref={surfaceRef}
          data-edge={placement ?? 'focus'}
          style={surfaceStyle}
        >
          {children}
          {placement && (
            <>
              <Divider
                surfaceRef={surfaceRef}
                edge={placement}
                ratio={ratio}
                onChange={setRatio}
              />
              {secondary}
            </>
          )}
          {drag && <DropPreview drag={drag} />}
        </div>
      </div>
    </div>
  );
}
