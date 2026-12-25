import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowUpRight,
  Clock3,
  Terminal,
  Monitor,
  Files,
  LogOut,
  FileText,
  PanelLeftClose,
  Square,
  Columns2,
  Rows2,
  MessagesSquare,
  Search,
} from 'lucide-react';
import { usesWorkspace, type Problem } from '@/catalog';
import { useLocalState, type Draft } from '@/session';
import { z } from 'zod';
import { Desktop, useWindows } from './desktop';
import { Modal } from '@/common';
import { summarizeSetup } from '@/environment';
import {
  answerFileName,
  createChat,
  createStudio,
  CRITERIA,
  describeCriteria,
  getContacts,
  STATEMENT,
  updateChat,
  type Source,
  type Studio,
  type WorkFile,
} from '@/solver';
import { ContactDialog, PromptConversation } from './conversations';
import { Divider, DropPreview, useFileDrag } from './panes';
import { isStacked, oppositeEdge, type Edge } from './split';
import { Editor, SidePanel, type Panel } from './files';
import styles from './studio.module.css';

const DISPLAY_MODES = ['Studio', 'Desktop'] as const;
const displaySchema = z.enum(DISPLAY_MODES).catch('Studio');

const TOOLS = [
  { name: '탐색기', icon: Files },
  { name: '검색', icon: Search },
  { name: '대화 기록', icon: MessagesSquare },
] as const;

const LAYOUTS = [
  { label: '라온만 보기', edge: null, icon: Square },
  { label: '좌우 분할', edge: 'right', icon: Columns2 },
  { label: '상하 분할', edge: 'bottom', icon: Rows2 },
] as const;

type PromptStudioProps = {
  problem: Problem;
  draft: Draft;
  clock: string;
  hasError: boolean;
  onSave: (change: Partial<Draft>) => void;
  onSubmit: () => void;
  onExit: () => void;
};

export function PromptStudio({
  problem,
  draft,
  clock,
  hasError,
  onSave,
  onSubmit,
  onExit,
}: PromptStudioProps) {
  const { value: display, setValue: setDisplay } = useLocalState(
    'project-c:solver:display',
    displaySchema,
    'Studio',
  );
  const isDesktop = display === 'Desktop';
  const windows = useWindows();
  const [finder, setFinder] = useState<Panel>('탐색기');
  const [panel, setPanel] = useState<Panel | null>('탐색기');
  const [edge, setEdge] = useState<Edge | null>('right');
  const [ratio, setRatio] = useState(50);
  const [isMobile, setIsMobile] = useState(false);
  const placement = isMobile && edge && !isStacked(edge) ? 'bottom' : edge;
  const [isReviewing, setIsReviewing] = useState(false);
  const [desktopContact, setDesktopContact] = useState<Source | null>(null);
  const [contactView, setContactView] = useState<Source | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const studio = draft.studio ?? createStudio();
  const contacts = getContacts(problem);
  const person = contacts.find(
    (contact) => contact.person === contactView?.person,
  );
  const channel =
    contacts.find((c) => c.person === desktopContact?.person) ?? contacts[0];
  const threadCount = studio.threads.filter(
    (thread) => thread.turns.length > 0,
  ).length;
  const answerName = answerFileName(problem);
  const environment = usesWorkspace(problem)
    ? `\n\n## 모의 가상환경\n${summarizeSetup(draft.setup)}`
    : '';
  const files: WorkFile[] = [
    {
      name: STATEMENT,
      text: `# ${problem.title}\n\n${problem.scenario}\n\n## 수행 과제\n${problem.task}${environment}`,
    },
    { name: CRITERIA, text: `# 평가 기준\n\n${describeCriteria(problem)}` },
    { name: answerName, text: draft.answer },
    ...studio.files,
  ];
  // Drafts saved before the single-document layout may contain several open tabs.
  const file =
    files.find((entry) => entry.name === studio.opened.at(-1)) ?? files[0];
  const { drag, fileButton } = useFileDrag(
    surfaceRef,
    isMobile,
    (name, side) => {
      setRatio(50);
      openFile(name, studio, side);
    },
  );
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 720px)');
    function updateScreen() {
      setIsMobile(mobile.matches);
      if (mobile.matches) {
        setPanel(null);
      }
    }
    updateScreen();
    mobile.addEventListener('change', updateScreen);
    return () => mobile.removeEventListener('change', updateScreen);
  }, []);
  function save(next: Studio) {
    onSave({ studio: next });
  }
  function closeMobilePanel() {
    if (isMobile) {
      setPanel(null);
    }
  }
  function openFile(name: string, next = studio, side: Edge = edge ?? 'right') {
    if (isDesktop) {
      windows.open('document');
    } else {
      closeMobilePanel();
    }
    setEdge(side);
    if (!edge) {
      setRatio(50);
    }
    if (next !== studio || studio.opened.at(-1) !== name) {
      save({ ...next, opened: [name] });
    }
  }
  function focusPrompt() {
    requestAnimationFrame(() =>
      promptRef.current?.focus({ preventScroll: true }),
    );
  }
  function changeLayout(side: Edge | null) {
    setRatio(50);
    setEdge(side);
    closeMobilePanel();
    if (!side) {
      focusPrompt();
    }
  }
  function showChat(next: Studio) {
    save(next);
    if (isDesktop) {
      windows.open('assistant');
    } else {
      if (panel && panel !== '탐색기') {
        setPanel('탐색기');
      }
      closeMobilePanel();
    }
    focusPrompt();
  }
  function addChat() {
    showChat({
      ...studio,
      active: studio.chats.length,
      chats: [...studio.chats, createChat()],
    });
  }
  function changeFile(name: string, text: string) {
    if (name === answerName) {
      onSave({ answer: text });
    } else {
      save({
        ...studio,
        files: studio.files.map((item) =>
          item.name === name ? { name, text } : item,
        ),
      });
    }
  }
  function openContact(person: string, index = -1) {
    if (isDesktop) {
      windows.open('slack');
      setDesktopContact({ person, index });
      return;
    }
    closeMobilePanel();
    setContactView({ person, index });
  }
  function closeContact() {
    setContactView(null);
    focusPrompt();
  }
  function quote(source: Source) {
    setContactView(null);
    showChat(updateChat(studio, { source }));
  }
  useEffect(() => {
    if (isDesktop) {
      return;
    }
    function shortcut(event: KeyboardEvent) {
      if (
        event.isComposing ||
        event.defaultPrevented ||
        document.querySelector('dialog[open]')
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey) {
        const key = event.key.toLowerCase();
        if (key === 'b') {
          event.preventDefault();
          setPanel((current) => (current ? null : '탐색기'));
        }
        if (key === 'p' || (key === 'f' && event.shiftKey)) {
          event.preventDefault();
          setPanel('검색');
        }
      }
      if (event.key === 'Escape') {
        if (panel) {
          setPanel(panel === '탐색기' ? null : '탐색기');
        } else if (edge) {
          setEdge(null);
          promptRef.current?.focus();
        }
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [panel, edge, isDesktop]);

  function selectSession(active: number) {
    showChat({ ...studio, active });
  }
  function openFinder(next: Panel) {
    setFinder(next);
    windows.open('files');
  }
  const currentPanel = isDesktop ? finder : panel;
  const sidebar = currentPanel && (
    <SidePanel
      key={currentPanel}
      panel={currentPanel}
      fileButton={isDesktop ? undefined : fileButton}
      onAdd={addChat}
      onSelect={selectSession}
      onPanel={isDesktop ? setFinder : setPanel}
      onExit={onExit}
      threadCount={threadCount}
      files={files}
      contacts={contacts}
      selected={
        (isDesktop ? windows.stack.includes('document') : edge)
          ? file.name
          : null
      }
      studio={studio}
      answerName={answerName}
      openContact={openContact}
      openFile={openFile}
    />
  );
  const conversation = (
    <PromptConversation
      onAdd={addChat}
      onSelectSession={isDesktop ? selectSession : undefined}
      isStatementOpen={!!placement && file.name === STATEMENT}
      problem={problem}
      studio={studio}
      contacts={contacts}
      files={files}
      inputRef={promptRef}
      onChange={save}
      openFile={openFile}
      openContact={openContact}
    />
  );
  const editor = (
    <Editor
      fileButton={isDesktop ? undefined : fileButton}
      onFlip={placement ? () => setEdge(oppositeEdge(placement)) : undefined}
      key={file.name}
      file={file}
      problem={problem}
      hasError={hasError}
      onEdit={(text) => changeFile(file.name, text)}
      onAttach={(attachment) => showChat(updateChat(studio, { attachment }))}
      onBack={() => changeLayout(null)}
    />
  );
  const surfaceStyle: CSSProperties & { '--split': string } = {
    '--split': ratio + '%',
  };
  return (
    <div
      className={styles.studio}
      data-panel={isDesktop || !!panel}
      data-desktop={isDesktop}
      data-dragging={!!drag}
    >
      <div
        hidden={isDesktop || !!panel}
        className={styles.rail}
        role="group"
        aria-label="작업 도구"
      >
        {TOOLS.map(({ name, icon: Icon }) => (
          <button
            key={name}
            title={name}
            aria-label={name}
            aria-controls="solver-sidebar"
            aria-expanded={panel === name}
            onClick={() => setPanel(name)}
          >
            <Icon size={25} strokeWidth={1.65} />
            {name === '대화 기록' && threadCount > 0 && (
              <span aria-hidden="true">{threadCount}</span>
            )}
          </button>
        ))}
        <button
          title="저장 후 나가기"
          aria-label="저장 후 나가기"
          onClick={onExit}
        >
          <LogOut size={20} />
        </button>
      </div>
      <div className={styles.toolbar}>
        <div className={styles.titleGroup}>
          {isDesktop ? (
            <button
              className={styles.icon}
              title="저장 후 나가기"
              aria-label="저장 후 나가기"
              onClick={onExit}
            >
              <LogOut size={18} />
            </button>
          ) : (
            panel && (
              <button
                className={styles.icon}
                title="사이드바 접기 (Ctrl/⌘ B)"
                aria-label="사이드바 접기"
                onClick={() => setPanel(null)}
              >
                <PanelLeftClose size={18} />
              </button>
            )
          )}
          <button
            className={styles.problem}
            title={problem.title + ' · 문제 설명 열기'}
            onClick={() => openFile(STATEMENT)}
          >
            <FileText size={15} />
            <span>{problem.title}</span>
          </button>
        </div>
        <div className={styles.switcher} role="group" aria-label="풀이 화면">
          {DISPLAY_MODES.map((mode) => {
            const Icon = mode === 'Studio' ? Terminal : Monitor;
            return (
              <button
                key={mode}
                aria-pressed={display === mode}
                onClick={() => setDisplay(mode)}
              >
                <Icon size={15} />
                {mode}
              </button>
            );
          })}
        </div>
        <div className={styles.submitGroup}>
          <div
            hidden={isDesktop}
            className={styles.layouts}
            role="group"
            aria-label="화면 배치"
          >
            {LAYOUTS.map(({ label, edge: side, icon: Icon }) => (
              <button
                key={label}
                aria-label={label}
                title={label}
                hidden={isMobile && side === 'right'}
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
          <span className={styles.clock} title="풀이 시간">
            <Clock3 size={15} />
            {clock}
          </span>
          <button
            className={styles.primary}
            onClick={() => setIsReviewing(true)}
          >
            제출 <ArrowUpRight size={15} />
          </button>
        </div>
      </div>
      <div className={styles.desk}>
        {isDesktop ? (
          <Desktop
            windows={windows}
            fileName={file.name}
            answerName={answerName}
            onAnswer={() => openFile(answerName)}
            onFiles={() => openFinder('탐색기')}
            contents={{
              files: sidebar,
              assistant: conversation,
              document: editor,
              slack: (
                <ContactDialog
                  key={channel.person + '-' + (desktopContact?.index ?? -1)}
                  contact={channel}
                  origin={desktopContact?.index ?? -1}
                  studio={studio}
                  onChange={save}
                  onClose={() => windows.close('slack')}
                  onArchive={() => openFinder('대화 기록')}
                  onQuote={quote}
                  messenger={{
                    contacts,
                    task: problem.task,
                    onSelect: openContact,
                    openFile,
                  }}
                />
              ),
            }}
          />
        ) : (
          <>
            <aside
              id="solver-sidebar"
              className={styles.side}
              inert={!panel}
              aria-label={panel ?? '사이드 패널'}
            >
              {sidebar}
            </aside>
            {panel && (
              <button
                className={styles.scrim}
                aria-label="사이드 패널 닫기"
                onClick={() => setPanel(null)}
              />
            )}
            <div
              ref={surfaceRef}
              className={styles.surface}
              data-edge={placement ?? 'focus'}
              style={surfaceStyle}
            >
              {conversation}
              {placement && (
                <>
                  <Divider
                    edge={placement}
                    ratio={ratio}
                    surfaceRef={surfaceRef}
                    onChange={setRatio}
                  />
                  {editor}
                </>
              )}
              {drag && <DropPreview drag={drag} />}
            </div>
          </>
        )}
        {hasError && (
          <div role="alert" className={styles.warning}>
            저장 공간이 부족하거나 사용할 수 없어 변경 사항이 이 창에만
            유지됩니다.
          </div>
        )}
      </div>
      {!isDesktop && person && contactView && (
        <ContactDialog
          contact={person}
          origin={contactView.index}
          studio={studio}
          onChange={save}
          onClose={closeContact}
          onArchive={() => {
            setContactView(null);
            setPanel('대화 기록');
          }}
          onQuote={quote}
        />
      )}
      {isReviewing && (
        <Modal title="제출 전 확인" onClose={() => setIsReviewing(false)}>
          <strong>{answerName}</strong>
          <pre className={styles.paper}>
            {draft.answer.trim() ? draft.answer : '작성된 답안이 없습니다.'}
          </pre>
          <p>
            {answerName}만 채점합니다. 제출 후에는 답안과 대화 기록을 결과
            화면에서 다시 볼 수 있어요.
          </p>
          <div className={styles.actions}>
            <button
              onClick={() => {
                setIsReviewing(false);
                openFile(answerName);
              }}
            >
              답안 편집
            </button>
            <button
              className={styles.primary}
              disabled={!draft.answer.trim()}
              onClick={onSubmit}
            >
              제출 및 채점
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
