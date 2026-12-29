import { useContext } from 'react';
import { IdeAssistant } from './ide-assistant';
import {
  useId,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type ReactNode,
} from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  AtSign,
  BookOpenText,
  ClipboardCheck,
  Copy,
  CornerDownLeft,
  FileInput,
  FilePenLine,
  ListChecks,
  MessagesSquare,
  Paperclip,
  MessageSquarePlus,
  Hash,
  TextQuote,
  UserRound,
  Users,
  X,
} from 'lucide-react';

import {
  getAnswerFile,
  TASK,
  type Problem,
  CRITERIA,
  getContactReply,
  getSource,
  getThread,
  getTitle,
  STATEMENT,
  updateChat,
  updateThread,
  type Contact,
  type Source,
  type Studio,
  type WorkFile,
} from './solver';
import styles from './studio.module.css';
import desktop from './desktop.module.css';
import { AppIcon, Avatar as Portrait } from './desktop-art';
import { WindowPane } from './mac-desktop/window-pane';
import type { SidebarState } from './mac-desktop/app-frame';
import { PaperIcon } from './mac-desktop/paper-icon';

function Avatar({ contact }: { contact: Contact }) {
  const Icon =
    contact.channel === '평가'
      ? ClipboardCheck
      : contact.channel === '기획'
        ? UserRound
        : Users;
  return (
    <span className={styles.avatar} data-person={contact.person}>
      <Icon size={16} />
    </span>
  );
}
function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState('복사');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setLabel('복사됨');
    } catch {
      setLabel('직접 선택해 복사하세요');
    }
  }
  return (
    <button onClick={copy}>
      <Copy size={16} />
      {label}
    </button>
  );
}
type HistoryListProps = {
  contacts: Contact[];
  term: string;
  studio: Studio;
  openContact: (person: string, index?: number) => void;
};
export function HistoryList({
  contacts,
  term,
  studio,
  openContact,
}: HistoryListProps) {
  const rows = contacts
    .map((contact) => {
      const thread = getThread(studio, contact.person);
      const latest = thread.turns.at(-1);
      const index = term
        ? thread.turns.findLastIndex((turn) =>
            (turn.question + ' ' + turn.reply).toLowerCase().includes(term),
          )
        : -1;
      const match = thread.turns[index];
      if (
        !match &&
        !(contact.person + ' ' + contact.role).toLowerCase().includes(term)
      ) {
        return null;
      }
      const preview = match
        ? match.question.toLowerCase().includes(term)
          ? match.question
          : match.reply
        : (latest?.reply ?? contact.role);
      const offset = preview.toLowerCase().indexOf(term);
      return {
        time: latest?.time ?? 0,
        button: (
          <button
            key={contact.person}
            className={styles.thread}
            onClick={() => openContact(contact.person, index)}
          >
            <Avatar contact={contact} />
            <span>
              <b>{contact.person}</b> <small>{thread.turns.length}회</small>
              <span>
                {offset > 12 ? '…' + preview.slice(offset - 5) : preview}
              </span>
            </span>
            {latest && (
              <time>
                {new Date(latest.time).toLocaleTimeString('ko-KR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            )}
          </button>
        ),
      };
    })
    .filter((row) => row !== null);
  return rows.length ? (
    rows.sort((a, b) => b.time - a.time).map((row) => row.button)
  ) : (
    <p>일치하는 대화가 없습니다.</p>
  );
}

type ContactDialogProps = SidebarState & {
  contact: Contact;
  origin: number;
  studio: Studio;
  onChange: (studio: Studio) => void;
  messenger: {
    contacts: Contact[];
    onSelect: (person: string) => void;
    openFile: (name: string) => void;
    task: string;
  };
  onArchive: () => void;
  onQuote: (source: Source) => void;
};
export function ContactDialog({
  contact,
  origin,
  studio,
  onChange,
  onArchive,
  onQuote,
  messenger,
  sidebarOpen,
  closeDrawer,
}: ContactDialogProps) {
  const { person } = contact;
  const material = contact.channel === '평가' ? CRITERIA : STATEMENT;
  const thread = getThread(studio, person);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState(origin);

  useEffect(() => {
    const log = logRef.current;
    if (!log) {
      return;
    }
    const source = log.querySelector('[data-highlighted="true"]');
    if (source) {
      source.scrollIntoView({ block: 'center' });
    } else if (thread.turns.length) {
      log.scrollTop = log.scrollHeight;
    }
  }, [thread.turns.length, target]);
  function send() {
    const question = thread.draft.trim();
    if (!question) {
      return;
    }
    const turn = {
      question,
      reply: getContactReply(contact, question),
      time: Date.now(),
    };
    onChange(
      updateThread(studio, {
        person,
        draft: '',
        turns: [...thread.turns, turn],
      }),
    );
    setTarget(-1);
  }
  const conversation = (
    <>
      <div
        ref={logRef}
        role="log"
        aria-label={person + ' 대화 내역'}
        className={desktop.messages}
      >
        <div className={desktop.brief}>
          <Portrait />
          <div>
            <b>{person}</b> <small>{contact.role}</small>
            <p>{contact.detail}</p>
            {contact.channel === '업무' && <p>{messenger.task}</p>}
            <div className={desktop.links}>
              <button
                className={desktop.material}
                onClick={() => messenger.openFile(material)}
              >
                <PaperIcon />
                {material}
                <ArrowUpRight size={16} />
              </button>
              {!thread.turns.length && (
                <button
                  className={styles.suggestion}
                  onClick={() => {
                    onChange(
                      updateThread(studio, {
                        ...thread,
                        draft: contact.suggestion,
                      }),
                    );
                    inputRef.current?.focus();
                  }}
                >
                  {contact.suggestion}
                  <ArrowUpRight size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
        {thread.turns.map((turn, index) => (
          <article key={index} data-highlighted={target === index}>
            <div className={desktop.brief}>
              <Portrait me />
              <div>
                <b>나</b>
                <p>{turn.question}</p>
              </div>
            </div>
            <div className={desktop.brief}>
              <Portrait />
              <div>
                <b>{person}</b>
                <p>{turn.reply}</p>
                <div className={styles.tools}>
                  <button onClick={() => onQuote({ person, index })}>
                    <TextQuote size={16} />
                    인용하기
                  </button>
                  <CopyButton text={turn.reply} />
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className={desktop.reply + ' yl-composer'}>
        <textarea
          ref={inputRef}
          rows={1}
          maxLength={2000}
          aria-label={person + '에게 질문'}
          placeholder={person + '에게 메시지 보내기'}
          value={thread.draft}
          onChange={(event) =>
            onChange(
              updateThread(studio, { ...thread, draft: event.target.value }),
            )
          }
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              send();
            }
          }}
        />
        <button
          className={styles.send}
          aria-label="담당자에게 보내기"
          onClick={send}
          disabled={!thread.draft.trim()}
        >
          <ArrowUp size={18} />
        </button>
      </div>
    </>
  );
  return (
    <SlackPane {...{ sidebarOpen, closeDrawer, person, messenger, onArchive }}>
      {conversation}
    </SlackPane>
  );
}

export function SlackPane({
  sidebarOpen,
  closeDrawer,
  person,
  messenger,
  onArchive,
  children,
}: SidebarState & {
  readonly person: string;
  readonly messenger: Pick<
    ContactDialogProps['messenger'],
    'contacts' | 'onSelect'
  >;
  readonly onArchive: () => void;
  readonly children: ReactNode;
}) {
  return (
    <WindowPane
      sidebarOpen={sidebarOpen}
      sidebarLabel="Slack 대화"
      sidebar={
        <>
          <strong className={desktop.section}>다이렉트 메시지</strong>
          {messenger.contacts.map((entry) => {
            const Icon =
              entry.channel === '업무'
                ? Hash
                : entry.channel === '평가'
                  ? ListChecks
                  : BookOpenText;
            return (
              <button
                key={entry.person}
                className={desktop.contact + ' yl-rail-item'}
                title={entry.person}
                aria-label={entry.person}
                aria-current={person === entry.person ? 'page' : undefined}
                onClick={() => {
                  closeDrawer();
                  messenger.onSelect(entry.person);
                }}
              >
                <Icon size={16} />
                <span>{entry.person}</span>
              </button>
            );
          })}
          <button
            className={desktop.contact + ' yl-rail-item'}
            title="대화 기록"
            aria-label="대화 기록"
            onClick={() => {
              closeDrawer();
              onArchive();
            }}
          >
            <MessagesSquare size={16} />
            <span>대화 기록</span>
          </button>
        </>
      }
    >
      <div className={styles.studio + ' ' + desktop.channel}>
        <h2 className={desktop.topic + ' yl-heading'}>
          <Hash size={18} />
          <span title={person}>{person}</span>
          <button
            className={styles.icon}
            aria-label="대화 기록 열기"
            title="대화 기록"
            onClick={onArchive}
          >
            <MessagesSquare size={18} />
          </button>
        </h2>
        {children}
      </div>
    </WindowPane>
  );
}

type PromptProps = {
  onAdd?: () => void;
  secondary?: {
    onClose: () => void;
    onFlip: () => void;
    drag: import('./panes').FileButton;
  };
  isStatementOpen: boolean;
  problem: Problem;
  files: WorkFile[];
  studio: Studio;
  contacts: Contact[];
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (next: Studio) => void;
  openFile: (name: string, next?: Studio) => void;
  openContact: (person: string, index?: number) => void;
};

type Picker =
  | { kind: 'files' }
  | { kind: 'people'; start: number; end: number; query: string };

export function PromptConversation({
  secondary,
  onAdd,
  isStatementOpen,
  problem,
  studio,
  contacts,
  files,
  inputRef,
  onChange,
  openFile,
  openContact,
}: PromptProps) {
  const ai = useContext(IdeAssistant);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [highlight, setHighlight] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const positionsRef = useRef(new Map<number, number>());
  const optionsId = useId();
  const { active } = studio;
  const chat = studio.chats[active];
  const answer = getAnswerFile(problem, studio.files);
  const options =
    picker?.kind === 'people'
      ? contacts.filter((contact) =>
          (contact.person + contact.role).toLowerCase().includes(picker.query),
        )
      : files.filter((file) => file.text.trim());
  function choose(index: number) {
    const option = options[index];
    if (!option || !picker) {
      return;
    }
    setPicker(null);
    if ('person' in option && picker.kind === 'people') {
      const { start, end } = picker;
      if (end > start) {
        onChange(
          updateChat(studio, {
            draft: chat.draft.slice(0, start) + chat.draft.slice(end),
          }),
        );
        requestAnimationFrame(() =>
          inputRef.current?.setSelectionRange(start, start),
        );
      }
      openContact(option.person);
    } else if ('name' in option) {
      onChange(updateChat(studio, { attachment: option }));
      inputRef.current?.focus();
    }
  }
  function typeDraft(value: string, end: number) {
    onChange(updateChat(studio, { draft: value }));
    const match = value.slice(0, end).match(/(?:^|\s)@([^\s@]*)$/);
    setPicker(
      match
        ? {
            kind: 'people',
            query: match[1].toLowerCase(),
            start: end - match[1].length - 1,
            end,
          }
        : null,
    );
    setHighlight(0);
  }
  function send() {
    if (!chat.draft.trim()) {
      return;
    }
    positionsRef.current.delete(active);
    setPicker(null);
    void ai?.ask(chat, active);
    inputRef.current?.focus();
  }
  useEffect(() => {
    if (!picker) {
      return;
    }
    function dismiss(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !composerRef.current?.contains(event.target)
      ) {
        setPicker(null);
      }
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [picker]);
  useLayoutEffect(() => {
    const log = logRef.current;
    if (log) {
      log.scrollTop =
        positionsRef.current.get(active) ??
        (chat.turns.length ? log.scrollHeight : 0);
    }
    setPicker(null);
  }, [active]);
  useLayoutEffect(() => {
    const log = logRef.current;
    if (log && chat.turns.length && !positionsRef.current.has(active)) {
      log.scrollTop = log.scrollHeight;
    }
  }, [active, chat.turns.length]);
  function sourceChip(source: Source) {
    return (
      <button
        className={styles.quote}
        onClick={() => openContact(source.person, source.index)}
      >
        <TextQuote size={16} />
        <b>{source.person}</b>
        <span>{getSource(studio, source)}</span>
      </button>
    );
  }
  function ask() {
    setPicker(
      picker?.kind === 'people'
        ? null
        : { kind: 'people', query: '', start: 0, end: 0 },
    );
    setHighlight(0);
    inputRef.current?.focus({ preventScroll: true });
  }
  return (
    <section
      data-prompt-pane
      className={styles.conversation}
      aria-label="풀이 대화"
    >
      <div className={styles.sessionBar + ' yl-heading'}>
        <MessagesSquare size={18} />
        {secondary ? (
          <button
            className={styles.fileTitle}
            {...secondary.drag(
              getTitle(chat, active),
              secondary.onFlip,
              active,
            )}
          >
            {getTitle(chat, active)}
          </button>
        ) : (
          <h2 title={getTitle(chat, active)}>{getTitle(chat, active)}</h2>
        )}
        <span aria-hidden="true" />
        {secondary ? (
          <button
            className={styles.icon}
            title="분할 닫기"
            aria-label="분할 닫기"
            onClick={secondary.onClose}
          >
            <X size={16} />
          </button>
        ) : (
          onAdd && (
            <button
              className={styles.icon}
              title="새 세션"
              aria-label="새 세션"
              onClick={onAdd}
            >
              <MessageSquarePlus size={18} />
            </button>
          )
        )}
      </div>
      <div
        ref={logRef}
        className={styles.log}
        role="log"
        aria-label="풀이 대화 내역"
        onScroll={(event) =>
          positionsRef.current.set(active, event.currentTarget.scrollTop)
        }
      >
        {!chat.turns.length && (
          <article className={styles.welcome}>
            <span className={styles.brand + ' yl-art'}>
              <AppIcon app="orca" size={24} />
            </span>
            {!isStatementOpen && <p>{problem.request}</p>}
            <p>
              {problem.practice
                ? '라온이 작업 파일을 참고해 답변하고 코드를 작성합니다.'
                : TASK}
            </p>
            <div className={styles.shortcuts}>
              {!isStatementOpen && (
                <button onClick={() => openFile(STATEMENT)}>
                  <BookOpenText size={16} />
                  문제 설명
                </button>
              )}
              {files.some((file) => file.name === CRITERIA) && (
                <button onClick={() => openFile(CRITERIA)}>
                  <ListChecks size={16} />
                  평가 기준
                </button>
              )}
              {answer && (
                <button onClick={() => openFile(answer)}>
                  <FilePenLine size={16} />
                  {answer} 열기
                </button>
              )}
            </div>
            <button className={styles.ask} onClick={ask}>
              @ 담당자에게 묻기
              <ArrowUpRight size={16} />
            </button>
          </article>
        )}
        {chat.turns.map((turn, index) => (
          <article key={index}>
            <div className={styles.user + ' yl-question'}>
              {turn.source && sourceChip(turn.source)}
              {turn.file && (
                <small>
                  <Paperclip size={16} />
                  {turn.file}
                </small>
              )}
              {turn.question}
            </div>
            <div className={styles.speaker}>
              <AppIcon app="orca" size={24} />
              라온
            </div>
            <p>{turn.reply}</p>
            <div className={styles.tools}>
              {studio.files.some((file) => file.name === 'notes.md') && (
                <button
                  onClick={() => {
                    const notes = studio.files.find(
                      (file) => file.name === 'notes.md',
                    );
                    if (!notes) {
                      return;
                    }
                    const text = [notes.text, turn.reply]
                      .filter(Boolean)
                      .join('\n\n');
                    const next = {
                      ...studio,
                      files: studio.files.map((file) =>
                        file === notes ? { ...file, text } : file,
                      ),
                    };
                    openFile(notes.name, next);
                  }}
                >
                  <FileInput size={16} />
                  메모에 추가
                </button>
              )}
              <CopyButton text={turn.reply} />
            </div>
          </article>
        ))}
      </div>
      <div ref={composerRef} className={styles.compose + ' yl-composer'}>
        {picker && (
          <div
            className={styles.picker}
            role="listbox"
            id={optionsId}
            aria-label={
              picker.kind === 'people' ? '담당자 선택' : '첨부 파일 선택'
            }
          >
            <small>
              {picker.kind === 'people' ? '담당자에게 묻기' : '파일 첨부'}
            </small>
            {options.map((option, index) => (
              <button
                key={index}
                id={optionsId + '-' + index}
                role="option"
                aria-selected={index === highlight}
                onPointerMove={() => setHighlight(index)}
                onClick={() => choose(index)}
              >
                {'person' in option ? (
                  <>
                    <Avatar contact={option} />
                    <span>
                      <b>{option.person}</b>
                      <small>{option.role}</small>
                    </span>
                  </>
                ) : (
                  <>
                    <PaperIcon />
                    <span>{option.name}</span>
                  </>
                )}
                <CornerDownLeft size={16} />
              </button>
            ))}
            {!options.length && <p>일치하는 담당자가 없습니다.</p>}
          </div>
        )}
        {chat.source && (
          <div className={styles.chip}>
            {sourceChip(chat.source)}
            <button
              aria-label="인용 해제"
              onClick={() => onChange(updateChat(studio, { source: null }))}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {chat.attachment && (
          <div className={styles.chip}>
            <PaperIcon />
            <span title={chat.attachment.name}>{chat.attachment.name}</span>
            <button
              aria-label="첨부 해제"
              onClick={() => onChange(updateChat(studio, { attachment: null }))}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <textarea
          ref={inputRef}
          rows={1}
          maxLength={2000}
          aria-label={secondary ? '두 번째 풀이 프롬프트' : '풀이 프롬프트'}
          placeholder="라온에게 요청하기"
          aria-controls={picker ? optionsId : undefined}
          aria-activedescendant={
            picker && options.length ? optionsId + '-' + highlight : undefined
          }
          value={chat.draft}
          onChange={(event) =>
            typeDraft(event.target.value, event.target.selectionStart)
          }
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (picker) {
              if (event.key === 'Escape') {
                event.preventDefault();
                setPicker(null);
                return;
              }
              if (
                (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
                options.length
              ) {
                event.preventDefault();
                const index =
                  (highlight +
                    (event.key === 'ArrowDown' ? 1 : -1) +
                    options.length) %
                  options.length;
                setHighlight(index);
                document
                  .getElementById(optionsId + '-' + index)
                  ?.scrollIntoView({ block: 'nearest' });
                return;
              }
              if (
                (event.key === 'Enter' && !event.shiftKey) ||
                (event.key === 'Tab' && options.length)
              ) {
                event.preventDefault();
                choose(highlight);
                return;
              }
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div className={styles.controls}>
          <button
            aria-label="파일 첨부"
            title="파일 첨부"
            aria-expanded={picker?.kind === 'files'}
            onClick={() => {
              setPicker(picker?.kind === 'files' ? null : { kind: 'files' });
              setHighlight(0);
              inputRef.current?.focus();
            }}
          >
            <Paperclip size={18} />
            <span>파일 첨부</span>
          </button>
          <button
            aria-label="담당자 선택"
            aria-expanded={picker?.kind === 'people'}
            onClick={ask}
          >
            <AtSign size={16} />
            <span>담당자</span>
          </button>
          <small>{ai?.busy ? '라온 작업 중…' : '라온'}</small>
          <button
            className={styles.send}
            aria-label="프롬프트 보내기"
            onClick={send}
            disabled={ai?.busy || !chat.draft.trim()}
          >
            <ArrowUp size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}
