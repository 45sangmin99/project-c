import {
  IconArrowForwardUp,
  IconArrowUp,
  IconChevronLeft,
  IconCornerUpLeft,
  IconPin,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useConversation, useTreeFiles, useWork } from './ade-context';
import { IconButton, TextButton } from './buttons';
import { FileIcon } from './file-icon';
import { Unread } from './header';
import { joinClasses } from './join-classes';
import { addressOf, sourceOf, type StaffLine, type Talk } from './staff';
import { StaffAvatar } from './staff-avatar';

const clock = new Intl.DateTimeFormat('ko-KR', { timeStyle: 'short' });
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** 담당자마다 따로 대화한다. 목록에서 고르면 그 사람과의 대화가 열린다. */
export function StaffChat() {
  const { chat } = useWork();
  const { talks } = useConversation();
  const talk = talks.find(({ person }) => person.id === chat?.person);
  return talk ? (
    <Room key={talk.person.id} talk={talk} target={chat?.line} />
  ) : (
    <TalkList talks={talks} />
  );
}

function TalkList({ talks }: { readonly talks: readonly Talk[] }) {
  const { openChat } = useWork();
  const latest = ({ lines }: Talk) => lines.at(-1)?.at ?? 0;
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto bg-(--ade-bg)">
      {talks
        .toSorted((a, b) => latest(b) - latest(a))
        .map(({ person, lines, unread }) => {
          const last = lines.at(-1);
          return (
            <li key={person.id} className="border-b border-(--ade-line)">
              <button
                type="button"
                onClick={() => openChat(person.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-(--ade-raise) focus-visible:outline-offset-[-3px]"
              >
                <StaffAvatar id={person.id} size="large" />
                <span className="min-w-0 flex-1">
                  <strong className="font-semibold">{person.name}</strong>
                  <small className="ml-1.5 text-(length:--ade-s) text-(--ade-muted)">
                    {person.team}
                  </small>
                  <span
                    className={joinClasses(
                      'block truncate text-(length:--ade-m)',
                      unread === 0 && 'text-(--ade-muted)',
                    )}
                  >
                    {last
                      ? (last.isMine ? '나: ' : '') +
                        (last.file ? nameOf(last.file) : last.text)
                      : '아직 나눈 대화가 없습니다'}
                  </span>
                </span>
                <span className="grid shrink-0 justify-items-end gap-1 text-(length:--ade-s) text-(--ade-muted)">
                  {last?.at !== undefined && clock.format(new Date(last.at))}
                  <Unread count={unread} />
                </span>
              </button>
            </li>
          );
        })}
    </ul>
  );
}

interface RoomProps {
  readonly talk: Talk;
  /** 확인한 내용에서 넘어왔으면 보여 줄 말의 자리 */
  readonly target?: number;
}

interface Sending {
  readonly text: string;
  readonly quote?: string;
  /** 보낼 때 있던 말의 수. 늘어나면 답이 온 것이다. */
  readonly count: number;
}

function Room({ talk: { person, lines }, target }: RoomProps) {
  const { send, isBlocked, openChat } = useWork();
  const { talks, link } = useConversation();
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const waiting =
    sending && link.connected && lines.length <= sending.count ? sending : null;
  const others = talks
    .filter((talk) => talk.person.id !== person.id)
    .reduce((sum, talk) => sum + talk.unread, 0);
  const about = [person.team, person.role].filter(Boolean).join(', ');
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const node = area.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [lines.length, waiting]);
  useEffect(() => {
    if (target !== undefined) {
      area.current
        ?.querySelector(`[data-line="${target}"]`)
        ?.scrollIntoView({ block: 'center' });
    }
  }, [target]);
  function submit() {
    const question = text.trim();
    const quote = replyTo?.slice(0, 300) ?? undefined;
    if (
      question &&
      !isBlocked &&
      !waiting &&
      send({
        type: 'staff.send',
        data: { text: question, person: addressOf(person), quote },
      })
    ) {
      setSending({ text: question, quote, count: lines.length });
      setText('');
      setReplyTo(null);
    }
  }
  const shown: readonly StaffLine[] = waiting
    ? [...lines, { isMine: true, text: waiting.text, quote: waiting.quote }]
    : lines;
  return (
    <>
      <div className="flex shrink-0 items-center gap-2.5 border-b border-(--ade-line) py-2.5 pr-3.5 pl-2">
        {talks.length > 1 ? (
          <span className="relative">
            <IconButton name="채팅 목록" onClick={() => openChat(null)}>
              <IconChevronLeft size={17} />
            </IconButton>
            <span className="pointer-events-none absolute -top-1 -right-1.5">
              <Unread count={others} />
            </span>
          </span>
        ) : (
          <span className="w-1" />
        )}
        <StaffAvatar id={person.id} />
        <span className="min-w-0 leading-[1.4]">
          <strong className="block font-semibold">{person.name}</strong>
          <small className="block truncate text-(length:--ade-s) text-(--ade-muted)">
            {about}
          </small>
        </span>
      </div>
      <div
        ref={area}
        role="log"
        aria-label={person.name + '와의 대화'}
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-(--ade-bg) px-3.5 pb-9 focus-visible:outline-offset-[-3px]"
      >
        {!shown.length && (
          <p className="m-auto max-w-60 text-center text-(length:--ade-m) text-(--ade-muted)">
            문제에 적히지 않은 업무 조건을 물어보세요. 한 번에 한 가지씩 물으면
            답을 받기 쉽습니다.
          </p>
        )}
        {shown.map((line, index) => (
          <Line
            key={index}
            line={line}
            index={index}
            person={person}
            isFirst={shown.at(index - 1)?.isMine !== line.isMine || index === 0}
            isLast={shown[index + 1]?.isMine !== line.isMine}
            isTarget={index === target}
            onReply={() => {
              setReplyTo(line.text);
              input.current?.focus();
            }}
          />
        ))}
        {waiting && (
          <div role="status" className="mt-3 flex gap-2">
            <StaffAvatar id={person.id} />
            <p className="self-center rounded-[4px_16px_16px_16px] bg-(--ade-raise) px-3 py-2 text-(--ade-muted)">
              답을 쓰고 있어요
            </p>
          </div>
        )}
      </div>
      <form
        className="shrink-0 bg-(--ade-bg) px-3 pt-2 pb-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {replyTo !== null && (
          <p className="mb-1.5 flex items-center gap-1.5 rounded-[10px] bg-(--ade-raise) py-0.5 pr-1 pl-3 text-(length:--ade-m) text-(--ade-muted)">
            <IconCornerUpLeft size={14} aria-hidden className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">{replyTo}</span>
            <IconButton name="답장 취소" onClick={() => setReplyTo(null)}>
              <IconX size={14} />
            </IconButton>
          </p>
        )}
        <div className="flex items-end gap-1.5 rounded-[20px] border border-(--ade-line-strong) py-1 pr-1 pl-3.5 focus-within:border-(--ade-muted)">
          <textarea
            ref={input}
            aria-label={person.name + '에게 메시지'}
            placeholder={person.name + ' 님에게 메시지 보내기'}
            rows={1}
            maxLength={8000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                submit();
              }
            }}
            className="field-sizing-content max-h-32 min-w-0 flex-1 resize-none border-0 bg-transparent py-1.25 [font-family:inherit] leading-[1.55] placeholder:text-(--ade-muted) focus-visible:outline-none"
          />
          <IconButton
            name="보내기"
            type="submit"
            disabled={!text.trim() || isBlocked || !!waiting}
            className="rounded-full! bg-(--ade-solid)! text-(--ade-on-solid)!"
          >
            <IconArrowUp size={16} />
          </IconButton>
        </div>
        <p className="mt-1.5 text-center text-(length:--ade-s) text-(--ade-muted)">
          담당자는 등록된 조건만 안내합니다. 직접 한 질문은 평가에 쓰입니다.
        </p>
      </form>
    </>
  );
}

interface LineProps {
  readonly line: StaffLine;
  readonly index: number;
  readonly person: Talk['person'];
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly isTarget: boolean;
  readonly onReply: () => void;
}

function Line({
  line,
  index,
  person,
  isFirst,
  isLast,
  isTarget,
  onReply,
}: LineProps) {
  const time = isLast && line.at !== undefined && (
    <time
      dateTime={new Date(line.at).toISOString()}
      className="shrink-0 text-(length:--ade-xs) text-(--ade-muted)"
    >
      {clock.format(new Date(line.at))}
    </time>
  );
  const quote = line.quote && (
    <span className="mb-1 block truncate border-l-2 border-current pl-2 text-(length:--ade-m) opacity-75">
      {line.quote}
    </span>
  );
  if (line.isMine) {
    return (
      <div
        data-line={index}
        className={joinClasses(
          'flex items-end justify-end gap-1.5',
          isFirst ? 'mt-3' : 'mt-1',
        )}
      >
        {time}
        <div className="max-w-[80%] min-w-0 rounded-[16px_4px_16px_16px] bg-(--ade-mine) px-3 py-2 leading-[1.55] wrap-anywhere whitespace-pre-wrap text-[#ffffff]">
          {quote}
          {line.text}
        </div>
      </div>
    );
  }
  return (
    <div
      data-line={index}
      className={joinClasses(
        'group grid grid-cols-[34px_minmax(0,1fr)] gap-x-2',
        isFirst ? 'mt-3' : 'mt-1',
      )}
    >
      {isFirst ? <StaffAvatar id={person.id} /> : <span />}
      <div className="min-w-0">
        {isFirst && (
          <p className="mb-0.75 text-(length:--ade-s) text-(--ade-muted)">
            {person.name}
          </p>
        )}
        <div className="flex items-end gap-1.5">
          {line.file ? (
            <SentFile path={line.file} note={line.text} />
          ) : (
            <div
              className={joinClasses(
                'min-w-0 rounded-[4px_16px_16px_16px] bg-(--ade-raise) px-3 py-2 leading-[1.55] wrap-anywhere whitespace-pre-wrap',
                isTarget && 'outline-2 outline-(--ade-blue)',
              )}
            >
              {line.text}
            </div>
          )}
          {time}
        </div>
        <LineActions
          line={line}
          source={sourceOf(person.id, index)}
          name={person.name}
          onReply={onReply}
        />
      </div>
    </div>
  );
}

function SentFile({
  path,
  note,
}: {
  readonly path: string;
  readonly note: string;
}) {
  const { list, open } = useTreeFiles();
  return (
    <button
      type="button"
      disabled={!list.some((file) => file.path === path)}
      onClick={() => open(path)}
      className="flex min-w-0 items-center gap-2.5 rounded-[4px_16px_16px_16px] border border-(--ade-line-strong) px-3 py-2 text-left hover:bg-(--ade-hover)"
    >
      <FileIcon path={path} />
      <span className="min-w-0 truncate">
        {nameOf(path)}
        {note && (
          <small className="block text-(length:--ade-s) text-(--ade-muted)">
            {note}
          </small>
        )}
      </span>
    </button>
  );
}

const small = 'text-(length:--ade-s)! text-(--ade-muted)';

/** 담당자의 말에 할 수 있는 일. 올리거나 초점이 갔을 때 보이고, 누를 자리가 없는 화면에서는 늘 보인다. */
function LineActions({
  line,
  source,
  name,
  onReply,
}: {
  readonly line: StaffLine;
  readonly source: string;
  readonly name: string;
  readonly onReply: () => void;
}) {
  const { notes, changeDraft, currentSession, openSession } = useWork();
  const { list } = useTreeFiles();
  const isKept = notes.items.some((note) => note.source === source);
  const { file } = line;
  function pass() {
    changeDraft(currentSession, (draft) =>
      file
        ? { ...draft, files: [...new Set([...draft.files, file])] }
        : {
            ...draft,
            quotes: [
              ...draft.quotes,
              { label: line.text, text: `${name}의 답:\n${line.text}` },
            ],
          },
    );
    openSession(currentSession);
  }
  return (
    <div className="relative -ml-1.5 flex flex-wrap items-center">
      {isKept && (
        <span className="flex h-7.5 items-center gap-1 px-2.5 text-(length:--ade-s) text-(--ade-muted)">
          <IconPin size={13} aria-hidden />
          확인한 내용에 적음
        </span>
      )}
      <span className="flex flex-wrap opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:absolute [@media(hover:hover)]:top-0 [@media(hover:hover)]:z-1 [@media(hover:hover)]:rounded-[10px] [@media(hover:hover)]:border [@media(hover:hover)]:border-(--ade-line) [@media(hover:hover)]:bg-(--ade-bg) [@media(hover:none)]:opacity-100">
        {!file && !isKept && (
          <TextButton
            className={small}
            onClick={() => notes.add(line.text, source)}
          >
            <IconPin size={13} aria-hidden />
            적어 두기
          </TextButton>
        )}
        {!file && (
          <TextButton className={small} onClick={onReply}>
            <IconCornerUpLeft size={13} aria-hidden />
            답장
          </TextButton>
        )}
        {(!file || list.some(({ path }) => path === file)) && (
          <TextButton className={small} onClick={pass}>
            <IconArrowForwardUp size={13} aria-hidden />
            AI에게
          </TextButton>
        )}
      </span>
    </div>
  );
}
