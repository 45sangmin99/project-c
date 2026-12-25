import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  AtSign,
  BookOpenText,
  ChevronLeft,
  ClipboardCheck,
  Copy,
  CornerDownLeft,
  FileInput,
  FilePenLine,
  FileText,
  ListChecks,
  MessagesSquare,
  Paperclip,
  Plus,
  Terminal,
  Sparkles,
  TextQuote,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { Modal } from '@/common';
import type { Problem } from '@/catalog';
import {
  answerFileName,
  CRITERIA,
  getContactReply,
  getSource,
  getThread,
  getTitle,
  sendPrompt,
  STATEMENT,
  updateChat,
  updateThread,
  type Contact,
  type Source,
  type Studio,
  type WorkFile,
} from '@/solver';
import styles from './studio.module.css';
import desktop from './desktop.module.css';
import { Avatar as Portrait } from './desktop-art';

function Avatar({ contact }: { contact: Contact }) {
  const Icon =
    contact.channel === '평가'
      ? ClipboardCheck
      : contact.channel === '기획'
        ? UserRound
        : Users;
  return (
    <span className={styles.avatar} data-person={contact.person}>
      <Icon size={17} />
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
      <Copy size={13} />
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

type ContactDialogProps = {
  contact: Contact;
  origin: number;
  studio: Studio;
  onChange: (studio: Studio) => void;
  onClose: () => void;
  messenger?: {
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
  onClose,
  onArchive,
  onQuote,
  messenger,
}: ContactDialogProps) {
  const { person } = contact;
  const material = contact.channel === '평가' ? CRITERIA : STATEMENT;
  const thread = getThread(studio, person);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState(origin);
  const isDialog = !messenger;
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
    if (isDialog) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [thread.turns.length, target, isDialog]);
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
        className={messenger ? desktop.messages : styles.dialogLog}
      >
        {messenger && (
          <div className={desktop.brief}>
            <Portrait />
            <div>
              <b>{person}</b>
              <small>{contact.role}</small>
              <p>{contact.detail}</p>
              {contact.channel === '업무' && <p>{messenger.task}</p>}
              <button onClick={() => messenger.openFile(material)}>
                <FileText size={17} />
                {material}
                <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
        )}
        {thread.turns.map((turn, index) => (
          <article key={index} data-highlighted={target === index}>
            {messenger ? (
              <div className={desktop.brief}>
                <Portrait me />
                <div>
                  <b>나</b>
                  <p>{turn.question}</p>
                </div>
              </div>
            ) : (
              <div className={styles.user}>{turn.question}</div>
            )}
            <div className={messenger ? desktop.brief : undefined}>
              {messenger && <Portrait />}
              <div>
                <b>{person}</b>
                <p>{turn.reply}</p>
                <div className={styles.tools}>
                  <button onClick={() => onQuote({ person, index })}>
                    <TextQuote size={14} />
                    인용하기
                  </button>
                  <CopyButton text={turn.reply} />
                </div>
              </div>
            </div>
          </article>
        ))}
        {!thread.turns.length && (
          <>
            {!messenger && <p>이 문제에 대해 궁금한 내용을 물어보세요.</p>}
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
              <ArrowUpRight size={14} />
            </button>
          </>
        )}
      </div>
      <div className={styles.compose}>
        <textarea
          ref={inputRef}
          rows={1}
          maxLength={2000}
          aria-label={person + '에게 질문'}
          placeholder={
            messenger ? person + '에게 메시지 보내기' : '담당자에게 질문하세요'
          }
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
        <div className={styles.controls}>
          <small>모의 대화 · 이 문제의 자료만 안내합니다</small>
          <button
            className={styles.send}
            aria-label="담당자에게 보내기"
            onClick={send}
            disabled={!thread.draft.trim()}
          >
            <ArrowUp size={17} />
          </button>
        </div>
      </div>
    </>
  );
  if (messenger) {
    return (
      <div className={desktop.messenger}>
        <div className={desktop.channels}>
          {messenger.contacts.map((entry) => (
            <button
              key={entry.person}
              title={entry.person}
              aria-label={entry.person}
              aria-pressed={person === entry.person}
              onClick={() => messenger.onSelect(entry.person)}
            >
              {entry.channel}
            </button>
          ))}
          <button title="대화 기록" aria-label="대화 기록" onClick={onArchive}>
            <MessagesSquare size={19} />
          </button>
        </div>
        <div className={desktop.channel}>
          <div className={desktop.topic}># {person}</div>
          {conversation}
        </div>
      </div>
    );
  }
  return (
    <Modal title={person} onClose={onClose}>
      <div className={styles.contactMeta}>
        <button onClick={onArchive}>
          <ChevronLeft size={15} />
          대화 기록
        </button>
        <Avatar contact={contact} />
        {contact.role}
      </div>
      {conversation}
    </Modal>
  );
}

type PromptProps = {
  onSelectSession?: (index: number) => void;
  onAdd: () => void;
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
  onSelectSession,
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
  const [picker, setPicker] = useState<Picker | null>(null);
  const [highlight, setHighlight] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const positionsRef = useRef(new Map<number, number>());
  const { active } = studio;
  const chat = studio.chats[active];
  const answer = answerFileName(problem);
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
    onChange(sendPrompt(problem, studio, Date.now()));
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
        <TextQuote size={15} />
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
      <div className={styles.sessionBar}>
        <Terminal size={17} />
        {onSelectSession ? (
          <select
            aria-label="풀이 세션"
            value={active}
            onChange={(event) => onSelectSession(Number(event.target.value))}
          >
            {studio.chats.map((session, index) => (
              <option key={index} value={index}>
                {getTitle(session, index)}
              </option>
            ))}
          </select>
        ) : (
          <h1 title={getTitle(chat, active)}>{getTitle(chat, active)}</h1>
        )}
        <span aria-hidden="true" />
        <button
          className={styles.icon}
          title="새 세션"
          aria-label="새 세션"
          onClick={onAdd}
        >
          <Plus size={18} />
        </button>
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
        {!chat.turns.length && onSelectSession && (
          <div className={desktop.welcome}>
            <Terminal size={56} />
            <h2>무엇을 도와드릴까요?</h2>
            <button onClick={() => openFile(answer)}>
              <FilePenLine size={15} />
              답안 작성
            </button>
          </div>
        )}
        {!chat.turns.length && !onSelectSession && (
          <article>
            <div className={styles.speaker}>
              <Sparkles size={18} />
              라온
            </div>
            {!isStatementOpen && <p>{problem.scenario}</p>}
            <p>{problem.task}</p>
            <div className={styles.shortcuts}>
              {!isStatementOpen && (
                <button onClick={() => openFile(STATEMENT)}>
                  <BookOpenText size={15} />
                  문제 설명
                </button>
              )}
              <button onClick={() => openFile(CRITERIA)}>
                <ListChecks size={15} />
                평가 기준
              </button>
              <button onClick={() => openFile(answer)}>
                <FilePenLine size={15} />
                {answer} 열기
              </button>
            </div>
            <button className={styles.ask} onClick={ask}>
              @ 담당자에게 묻기
              <ArrowUpRight size={14} />
            </button>
          </article>
        )}
        {chat.turns.map((turn, index) => (
          <article key={index}>
            <div className={styles.user}>
              {turn.source && sourceChip(turn.source)}
              {turn.file && (
                <small>
                  <Paperclip size={13} />
                  {turn.file}
                </small>
              )}
              {turn.question}
            </div>
            <div className={styles.speaker}>
              <Sparkles size={18} />
              라온
            </div>
            <p>{turn.reply}</p>
            <div className={styles.tools}>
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
                <FileInput size={14} />
                메모에 추가
              </button>
              <CopyButton text={turn.reply} />
            </div>
          </article>
        ))}
      </div>
      <div ref={composerRef} className={styles.compose}>
        {picker && (
          <div
            className={styles.picker}
            role="listbox"
            id="prompt-options"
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
                id={'option-' + index}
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
                    <FileText size={16} />
                    <span>{option.name}</span>
                  </>
                )}
                <CornerDownLeft size={14} />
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
              <X size={14} />
            </button>
          </div>
        )}
        {chat.attachment && (
          <div className={styles.chip}>
            <Paperclip size={14} />
            {chat.attachment.name}
            <button
              aria-label="첨부 해제"
              onClick={() => onChange(updateChat(studio, { attachment: null }))}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <textarea
          ref={inputRef}
          rows={1}
          maxLength={2000}
          aria-label="풀이 프롬프트"
          placeholder="라온에게 요청하기"
          aria-controls={picker ? 'prompt-options' : undefined}
          aria-activedescendant={
            picker && options.length ? 'option-' + highlight : undefined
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
                  .getElementById('option-' + index)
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
            onClick={() => {
              setPicker(picker?.kind === 'files' ? null : { kind: 'files' });
              setHighlight(0);
              inputRef.current?.focus();
            }}
          >
            <Paperclip size={17} />
          </button>
          <button aria-label="담당자 선택" onClick={ask}>
            <AtSign size={16} />
            담당자
          </button>
          <small>모의 대화</small>
          <button
            className={styles.send}
            aria-label="프롬프트 보내기"
            onClick={send}
            disabled={!chat.draft.trim()}
          >
            <ArrowUp size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}

export function ConversationRecord({ studio }: { studio: Studio }) {
  return (
    <div className={styles.record}>
      {studio.files.map(
        (file) =>
          file.text && (
            <details key={file.name}>
              <summary>{file.name} · 작업 파일</summary>
              <article>{file.text}</article>
            </details>
          ),
      )}
      {studio.threads.map(
        (thread) =>
          thread.turns.length > 0 && (
            <details key={thread.person}>
              <summary>
                <MessagesSquare size={15} />
                {thread.person} · {thread.turns.length}회
              </summary>
              {thread.turns.map((turn, i) => (
                <article key={i}>
                  <b>{turn.question}</b>
                  <p>{turn.reply}</p>
                </article>
              ))}
            </details>
          ),
      )}
      {studio.chats.map(
        (chat, index) =>
          chat.turns.length > 0 && (
            <details key={index}>
              <summary>풀이 대화 · {getTitle(chat, index)}</summary>
              {chat.turns.map((turn, i) => (
                <article key={i}>
                  <b>{turn.question}</b>
                  {turn.source && (
                    <blockquote>
                      {turn.source.person} · {getSource(studio, turn.source)}
                    </blockquote>
                  )}
                  {turn.file && <small>첨부 · {turn.file}</small>}
                  <p>{turn.reply}</p>
                </article>
              ))}
            </details>
          ),
      )}
    </div>
  );
}
