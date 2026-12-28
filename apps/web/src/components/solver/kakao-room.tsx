import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, Search, X } from 'lucide-react';

export type Person = {
  readonly name: string;
  readonly status: string;
  readonly avatar: string;
};

export type Message = {
  readonly body: string;
  readonly mine?: boolean;
  readonly time?: string;
};

type FaceProps = {
  readonly person: Person;
  readonly size?: number;
};

export function Face({ person, size = 38 }: FaceProps) {
  return (
    <Image
      width={size}
      height={size}
      unoptimized
      draggable={false}
      className="shrink-0 rounded-[40%]"
      alt=""
      src={'/solver/avatar-' + person.avatar + '.svg'}
    />
  );
}

type BubbleProps = {
  readonly person: Person;
  readonly message: Message;
};

function Bubble({ person, message }: BubbleProps) {
  return (
    <div className="flex items-start gap-2.5">
      {!message.mine && <Face person={person} size={35} />}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {message.mine ? (
          <span className="visually-hidden">나</span>
        ) : (
          <span className="truncate text-[12px] font-medium text-[#364553]">
            {person.name}
          </span>
        )}
        <div
          className={
            'flex items-end gap-1.5 ' +
            (message.mine ? 'flex-row-reverse pl-6' : '')
          }
        >
          <p
            className={
              'relative min-w-0 max-w-[410px] rounded-[10px] px-2.5 py-1.5 leading-[1.45] whitespace-pre-wrap [word-break:normal] [overflow-wrap:anywhere] shadow-[0_1px_1px_#354b5d1a] ' +
              (message.mine ? 'bg-[#ffeb33]' : 'bg-[#fff]')
            }
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 8 10"
              className={
                'absolute top-[5px] h-2.5 w-2 ' +
                (message.mine
                  ? '-right-[6px] -scale-x-100 fill-[#ffeb33]'
                  : '-left-[6px] fill-[#fff]')
              }
            >
              <path d="M8 0C6 1 3 1 0 1Q3 8 8 10Z" />
            </svg>
            {message.body}
          </p>
          {message.time && (
            <span className="shrink-0 text-[10px] text-[#465966]">
              {message.time}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

type ComposerProps = {
  readonly draft: string;
  readonly onDraft: (value: string) => void;
  readonly onSend: () => void;
};

function Composer({ draft, onDraft, onSend }: ComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  return (
    <form
      className="shrink-0 bg-[#fff] px-3.5 pt-3 pb-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.trim()) {
          onSend();
          inputRef.current?.focus();
        }
      }}
    >
      <textarea
        ref={inputRef}
        rows={3}
        aria-label="카카오톡 메시지"
        placeholder="메시지 입력"
        className="block w-full resize-none border-0 bg-transparent p-0 [font:inherit] text-[#191919] outline-none placeholder:text-[#92969a] focus:outline-none"
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key !== 'Enter' ||
            event.shiftKey ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229
          ) {
            return;
          }
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="mt-3 flex items-center">
        <button
          type="submit"
          disabled={!draft.trim()}
          className="ml-auto h-7 min-w-[64px] rounded-panel bg-[#ffeb33] text-[12px] font-medium text-[#332620] enabled:hover:bg-[#ffe219] disabled:bg-[#f6f6f6] disabled:text-[#a8a8aa] disabled:opacity-100"
        >
          전송
        </button>
      </div>
    </form>
  );
}

type KakaoRoomProps = ComposerProps & {
  readonly person: Person;
  readonly messages: Message[];
  readonly onBack: () => void;
};

const HEADER_BUTTON =
  'relative z-2 grid size-8 shrink-0 place-items-center rounded-panel hover:bg-[#23384912] aria-expanded:bg-[#23384912]';

export function KakaoRoom({
  person,
  messages,
  draft,
  onDraft,
  onSend,
  onBack,
}: KakaoRoomProps) {
  const [search, setSearch] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const query = search?.trim().toLowerCase();
  const matches = query
    ? messages.filter((message) => message.body.toLowerCase().includes(query))
    : messages;

  useEffect(() => {
    const log = logRef.current;
    if (log) {
      log.scrollTop = log.scrollHeight;
    }
  }, [messages, search]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#bacee0] pt-7 text-[13px] text-[#191919] [color-scheme:light]">
      <div className="flex h-[56px] shrink-0 items-center gap-2 pr-3 pl-1">
        <button
          type="button"
          className={HEADER_BUTTON}
          aria-label="목록으로"
          onClick={onBack}
        >
          <ChevronLeft size={22} strokeWidth={1.7} />
        </button>
        <Face person={person} size={34} />
        <div className="mr-auto min-w-0">
          <h2 className="truncate text-[14px] font-semibold text-[#15212d]">
            {person.name}
          </h2>
          <span className="block text-[11px] text-[#4a5e6e]">모의 대화</span>
        </div>
        <button
          type="button"
          className={HEADER_BUTTON}
          aria-label="검색"
          aria-expanded={search !== null}
          onClick={() => setSearch(search === null ? '' : null)}
        >
          <Search size={19} strokeWidth={1.7} />
        </button>
      </div>
      {search !== null && (
        <div className="mx-3 mt-2 flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] bg-[#ffffffdb] pr-1 pl-2.5 text-[12px] text-[#586674]">
          <Search size={14} />
          <input
            autoFocus
            aria-label="카카오톡 검색"
            placeholder="메시지 검색"
            className="min-w-0 flex-1 border-0 bg-transparent p-0 [font:inherit] text-[#191919] focus:outline-none"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                setSearch(null);
              }
            }}
          />
          {query && <span>{matches.length}건</span>}
          <button
            className="grid size-6 place-items-center rounded-full hover:bg-[#0000000d]"
            aria-label="검색 닫기"
            onClick={() => setSearch(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}
      <div
        className="min-h-0 flex-1 overflow-y-auto px-3.5 pt-2 pb-4"
        role="log"
        aria-label="대화 내용"
        ref={logRef}
      >
        <div className="flex flex-col gap-4">
          {matches.map((message, i) => (
            <Bubble key={i} person={person} message={message} />
          ))}
        </div>
      </div>
      <Composer
        draft={draft}
        onDraft={onDraft}
        onSend={() => {
          setSearch(null);
          onSend();
        }}
      />
    </div>
  );
}
