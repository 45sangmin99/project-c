import { useState, useRef, useEffect, useLayoutEffect } from "react";
import {
  ArrowUp,
  Hash,
  MessageCircle,
  Search,
  Smile,
  Sparkles,
  X,
  Users,
} from "lucide-react";
import { people, normalize, type Room } from "../../../packages/core/catalog";
import { Glyph, useStored, useChatLayout } from "./shared";

import type {
  ChatLine as Message,
  Quote,
} from "../../../packages/core/assistant";
const clock = new Intl.DateTimeFormat("ko-KR", {
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric",
});
const reactions = ["👍", "🙌", "😂", "❤️", "🥹", "🔥", "🎮", "👀"];

const channels = [
  { id: "general", name: "일반 채팅" },
  { id: "party", name: "파티 모집" },
  { id: "talk", name: "잡담" },
] as const;
type Channel = (typeof channels)[number];

const samples: Record<Channel["id"], [number, string][]> = {
  general: [
    [1, "오늘 저녁에 다들 시간 돼?"],
    [2, "나 9시부터 가능! 이번엔 뭐 할까?"],
    [0, "오랜만에 넷이서 피크 어때? ⛰️"],
    [3, "좋아 ㅋㅋ 이번엔 꼭 정상까지 가자"],
    [1, "그럼 9시에 여기서 만나자 🙌"],
  ],
  party: [
    [4, "지금 칼바람 한 판 할 사람? 두 자리 남았어"],
    [7, "나 갈래! 5분만 기다려 줘"],
    [0, "나도 접속 중이야"],
    [4, "딱 다섯 명이다. 게임방 1에서 보자 🎮"],
  ],
  talk: [
    [2, "다들 저녁 뭐 먹었어?"],
    [3, "난 떡볶이 시켰어 ㅋㅋ"],
    [0, "어제 얘기한 그 집?"],
    [3, "응! 거기 튀김도 맛있어"],
  ],
};
function initialMessages(room: Room, channel: Channel): Message[] {
  if (room.id !== "room-0") return [];
  const lines = samples[channel.id];
  const now = Date.now();
  return lines.map(([author, text], i) => ({
    author,
    text,
    at: now - (lines.length - i) * 60000,
  }));
}
export function useChatTabs() {
  const [channel, setChannel] = useState<Channel>(channels[0]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const recent = useRef<Message[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);
  return {
    channel,
    setChannel,
    recent,
    field,
    draft: drafts[channel.id] ?? "",
    write: (text: string) =>
      setDrafts((old) => ({ ...old, [channel.id]: text })),
  };
}

export type ChatTabs = ReturnType<typeof useChatTabs>;

export function Chat({
  room,
  tabs,
  ask,
}: {
  room: Room;
  tabs: ChatTabs;
  ask: (quote: Quote) => void;
}) {
  const { channel, setChannel } = tabs;
  const [search, find] = useState<string | null>(null);
  function select(next: Channel) {
    setChannel(next);
    find(null);
  }
  return (
    <section className="chat" aria-label="서버 채팅">
      <div className="chat-heading">
        <div className="chat-tabs" role="tablist" aria-label="채팅 채널">
          {channels.map((item, i) => (
            <button
              key={item.id}
              id={"tab-" + item.id}
              role="tab"
              aria-controls="chat-panel"
              aria-selected={channel.id === item.id}
              tabIndex={channel.id === item.id ? 0 : -1}
              onClick={() => select(item)}
              onKeyDown={(e) => {
                const n = channels.length;
                let next;
                if (e.key === "ArrowRight") next = (i + 1) % n;
                else if (e.key === "ArrowLeft") next = (i + n - 1) % n;
                else if (e.key === "Home") next = 0;
                else if (e.key === "End") next = n - 1;
                else return;
                e.preventDefault();
                select(channels[next]);
                document.getElementById("tab-" + channels[next].id)?.focus();
              }}
            >
              <Hash size={16} />
              {item.name}
            </button>
          ))}
        </div>
        <span className="chat-total" title="서버 멤버">
          <Users size={15} />
          {room.members.length + 1}
        </span>
        <button
          className="circle"
          aria-label={search === null ? "대화 검색" : "검색 닫기"}
          aria-expanded={search !== null}
          onClick={() => find(search === null ? "" : null)}
        >
          {search === null ? <Search size={19} /> : <X size={18} />}
        </button>
      </div>
      <div
        id="chat-panel"
        role="tabpanel"
        aria-labelledby={"tab-" + channel.id}
      >
        {search !== null && (
          <div className="chat-search">
            <Search size={16} />
            <input
              autoFocus
              type="search"
              aria-label="대화 검색"
              placeholder={channel.name + "에서 메시지 또는 멤버 이름 검색"}
              value={search}
              onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") find(null);
              }}
            />
          </div>
        )}
        <Conversation
          key={channel.id}
          room={room}
          tabs={tabs}
          ask={ask}
          search={search}
          onSend={() => find(null)}
        />
      </div>
    </section>
  );
}

function Conversation({
  room,
  tabs,
  ask,
  search,
  onSend,
}: {
  room: Room;
  tabs: ChatTabs;
  ask: (quote: Quote) => void;
  search: string | null;
  onSend: () => void;
}) {
  const { channel, draft, write, recent, field } = tabs;
  // Keep the original general chat history under its existing storage key.
  const key =
    "chat." + room.id + (channel.id === "general" ? "" : "." + channel.id);
  const [messages, save] = useStored<Message[]>(
    key,
    initialMessages(room, channel),
  );
  const [picker, pick] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    recent.current = messages.slice(-20);
  }, [recent, messages]);
  const emoji = useRef<HTMLDivElement>(null);
  const term = normalize(search ?? "");
  const visible = term
    ? messages.filter(
        (m) =>
          normalize(m.text).includes(term) ||
          normalize(people[m.author].name).includes(term),
      )
    : messages;
  const today = day.format(new Date());
  useLayoutEffect(() => {
    const el = log.current!;
    el.scrollTop = term ? 0 : el.scrollHeight;
  }, [messages, term]);
  useChatLayout(log, field, draft);
  useEffect(() => {
    if (!picker) return;
    function outside(e: PointerEvent) {
      if (!emoji.current?.contains(e.target as Node)) pick(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        pick(false);
        field.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [picker]);
  function send() {
    const text = draft.trim();
    if (!text) return;
    const message = { author: 0, text, at: Date.now() };
    save((old) => [...old, message]);
    write("");
    onSend();
    pick(false);
    field.current?.focus();
  }
  function addEmoji(symbol: string) {
    const el = field.current!;
    const start = el.selectionStart;
    if (draft.length + symbol.length - el.selectionEnd + start > 2000) return;
    write(draft.slice(0, start) + symbol + draft.slice(el.selectionEnd));
    pick(false);
    el.focus();
    requestAnimationFrame(() =>
      el.setSelectionRange(start + symbol.length, start + symbol.length),
    );
  }
  return (
    <>
      <div
        className="conversation"
        ref={log}
        role="log"
        aria-label="메시지 목록"
      >
        {!visible.length && (
          <div className="no-messages">
            <MessageCircle size={30} />
            <b>{term ? "일치하는 메시지가 없어요" : "# " + channel.name}</b>
            {!term && <span>첫 메시지로 대화를 시작해 보세요.</span>}
          </div>
        )}
        {visible.map((m, i) => {
          const date = day.format(m.at),
            mine = m.author === 0;
          return (
            <div key={i}>
              {(i === 0 || day.format(visible[i - 1].at) !== date) && (
                <div className="day">{date === today ? "오늘" : date}</div>
              )}
              <div className={mine ? "post mine" : "post"}>
                {!mine && <Glyph id={m.author} size={36} />}
                <div className="post-copy">
                  <div className="byline">
                    <b>{mine ? "나" : people[m.author].name}</b>
                    <time dateTime={new Date(m.at).toISOString()}>
                      {clock.format(m.at)}
                    </time>
                  </div>
                  <p>{m.text}</p>
                  <button
                    className="ask-about"
                    type="button"
                    title="이 메시지를 AI에게 묻기"
                    aria-label="이 메시지를 AI에게 묻기"
                    onClick={() =>
                      ask({
                        name: mine ? "나" : people[m.author].name,
                        text: m.text,
                      })
                    }
                  >
                    <Sparkles size={15} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div ref={emoji} className="emoji">
          {picker && (
            <div className="emoji-menu">
              {reactions.map((s) => (
                <button type="button" key={s} onClick={() => addEmoji(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
          <button
            className="circle"
            type="button"
            aria-label="이모지"
            aria-expanded={picker}
            onClick={() => pick(!picker)}
          >
            <Smile size={21} />
          </button>
        </div>
        <textarea
          rows={1}
          maxLength={2000}
          aria-label="채팅 메시지"
          ref={field}
          placeholder={channel.name + "에 메시지 보내기"}
          value={draft}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button
          type="submit"
          className="circle primary"
          aria-label="메시지 보내기"
          disabled={!draft.trim()}
        >
          <ArrowUp size={20} />
        </button>
      </form>
    </>
  );
}
