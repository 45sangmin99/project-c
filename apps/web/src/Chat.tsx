import {
  useState,
  useRef,
  useLayoutEffect,
  useMemo,
  type ReactNode,
} from "react";
import {
  ChevronLeft,
  Hash,
  MessageCircle,
  Search,
  Sparkles,
  X,
  Users,
} from "lucide-react";
import {
  people,
  presence,
  normalize,
  type Room,
} from "../../../packages/core/catalog";
import { Glyph, useStored, useChatLayout } from "./shared";
import { Composer } from "./Composer";
import {
  meetingRoom,
  meetingChannel,
  meetingMessages,
  myMention,
} from "../../../packages/core/meeting";
import { MeetingBar } from "./Meeting";
import type { VoiceState } from "./Voice";

import {
  displaySummaryNames,
  type ChatLine as Message,
} from "../../../packages/core/assistant";
import type { useAssistant } from "./Assistant";

type ChatAssistant = Pick<ReturnType<typeof useAssistant>, "launch">;
const clock = new Intl.DateTimeFormat("ko-KR", {
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

const defaultChannels = [
  { id: "general", name: "일반 채팅" },
  { id: "party", name: "파티 모집" },
  { id: "talk", name: "잡담" },
] as const;
const travelChannels = [
  meetingChannel,
  { id: "transport", name: "숙소·교통" },
  { id: "food", name: "맛집" },
];
type Channel = { id: string; name: string };

const samples: Record<string, [number, string][]> = {
  transport: [
    [10, "다섯 명에 캐리어까지 실어야 하니까 7인승도 같이 비교해 볼게."],
    [5, "나는 함덕 해변에서 걸어갈 수 있는 숙소 위주로 볼게!"],
    [8, "좋아. 숙소랑 렌터카 후보 두 개씩만 추려서 다음 회의에서 고르자."],
  ],
  food: [
    [5, "함덕에서 첫날 저녁으로 흑돼지 어때?"],
    [2, "좋아! 둘째 날 우도 가면 땅콩 아이스크림도 먹자 🍦"],
    [10, "가고 싶은 곳 있으면 여기다 모아 두자!"],
  ],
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
    [4, "딱 다섯 명이다. 칼바람 방에서 보자 🎮"],
  ],
  talk: [
    [2, "다들 저녁 뭐 먹었어?"],
    [3, "난 떡볶이 시켰어 ㅋㅋ"],
    [0, "어제 얘기한 그 집?"],
    [3, "응! 거기 튀김도 맛있어"],
  ],
};
export function initialMessages(room: Room, channel: Channel): Message[] {
  if (room.id !== meetingRoom.id && room.id !== "room-0") return [];
  if (channel.id === meetingChannel.id) return meetingMessages(Date.now());
  const lines = samples[channel.id] ?? [];
  const now = Date.now();
  return lines.map(([author, text], i) => ({
    author,
    text,
    at: now - (lines.length - i) * 60000,
  }));
}
export function chatKey(room: Room, channel: Channel) {
  return "chat." + room.id + (channel.id === "general" ? "" : "." + channel.id);
}
// The two incoming messages on the home briefing also appear in a new DM.
function initialDirect(id: number): Message[] {
  const text =
    id === 1
      ? "오늘 9시에 내전 가능?"
      : id === 8
        ? "토요일 대회 탑이랑 미드 두 자리 남았어. 같이 할래?"
        : null;
  return text ? [{ author: id, text, at: Date.now() - 20 * 60000 }] : [];
}

export function useChatTabs(initialFriend: number | null = null, room?: Room) {
  const [direct, openDirect] = useState<number | null>(initialFriend);
  const [dmDrafts, saveDmDrafts] = useStored<Record<number, string>>(
    "drafts",
    {},
  );
  const channels =
    room?.id === meetingRoom.id ? travelChannels : defaultChannels;
  const [channel, setChannel] = useState<Channel>(channels[0]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const recent = useRef<Message[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);
  return {
    channels,
    channel,
    direct,
    openDirect,
    name: direct !== null ? people[direct].name : channel.name,
    setChannel,
    recent,
    field,
    draft:
      direct === null ? (drafts[channel.id] ?? "") : (dmDrafts[direct] ?? ""),
    write: (text: string) => {
      if (direct !== null) saveDmDrafts((old) => ({ ...old, [direct]: text }));
      else setDrafts((old) => ({ ...old, [channel.id]: text }));
    },
  };
}

export type ChatTabs = ReturnType<typeof useChatTabs>;

export function Chat({
  room,
  tabs,
  ai,
  showMembers,
  showFriends,
  voice,
  share,
  workspace,
}: {
  tabs: ChatTabs;
  voice?: VoiceState;
  workspace?: {
    navigation: ReactNode;
    content?: ReactNode;
    action?: ReactNode;
  };
} & (
  | {
      room: Room;
      ai: ChatAssistant;
      share: () => void;
      showMembers: () => void;
      showFriends?: never;
    }
  | {
      room?: never;
      ai?: never;
      share?: never;
      showMembers?: never;
      showFriends: () => void;
    }
)) {
  const { channel, direct } = tabs;
  const [search, find] = useState<string | null>(null);
  useLayoutEffect(() => find(null), [channel.id]);
  const thread =
    direct !== null
      ? { storageKey: "direct." + direct, initial: initialDirect(direct) }
      : room
        ? {
            storageKey: chatKey(room, channel),
            initial: initialMessages(room, channel),
          }
        : null;
  if (!thread) return null;

  return (
    <section
      className="chat"
      data-reading={!!workspace?.content || undefined}
      aria-label={room ? "서버 채팅" : "개인 DM 대화"}
    >
      <div className="chat-heading">
        {direct !== null ? (
          <div className="direct-title">
            <button
              className={room ? "circle" : "circle dm-back"}
              aria-label={
                room ? "서버 채팅으로 돌아가기" : "친구 목록으로 돌아가기"
              }
              onClick={() => {
                if (showFriends) showFriends();
                else tabs.openDirect(null);
                find(null);
              }}
            >
              <ChevronLeft size={20} />
            </button>
            <Glyph id={direct} size={34} />
            <h2>{tabs.name}</h2>
            {room ? (
              <small>이 기기에만 저장</small>
            ) : (
              <small className="dm-presence">
                <i className="online" data-status={presence(direct)} />
                {presence(direct)}
              </small>
            )}
          </div>
        ) : workspace ? (
          workspace.navigation
        ) : (
          <h2 className="channel-name">
            <Hash size={19} /> {channel.name}
          </h2>
        )}
        {workspace?.action ?? (
          <div className="chat-tools">
            {room && direct === null && (
              <button
                className="chat-total"
                title="멤버 목록"
                aria-label="멤버 목록"
                onClick={showMembers}
              >
                <Users size={15} />
                {room.members.length + 1}
              </button>
            )}
            <button
              className="circle"
              aria-label={search === null ? "대화 검색" : "검색 닫기"}
              aria-expanded={search !== null}
              onClick={() => find(search === null ? "" : null)}
            >
              {search === null ? <Search size={19} /> : <X size={18} />}
            </button>
          </div>
        )}
      </div>
      {workspace?.content}
      <div
        id="chat-panel"
        hidden={!!workspace?.content}
        role={workspace ? "tabpanel" : "region"}
        aria-label={tabs.name + " 대화"}
      >
        {room?.id === meetingRoom.id && voice && ai && direct === null && (
          <MeetingBar voice={voice} launch={() => ai.launch()} share={share} />
        )}
        {search !== null && (
          <div className="chat-search">
            <Search size={16} />
            <input
              autoFocus
              type="search"
              aria-label="대화 검색"
              placeholder={tabs.name + "에서 메시지 검색"}
              value={search}
              onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") find(null);
              }}
            />
          </div>
        )}
        <Conversation
          key={direct ?? channel.id}
          {...thread}
          previewMeeting={channel.id === meetingChannel.id && direct === null}
          tabs={tabs}
          ai={ai}
          search={search}
          onSend={() => find(null)}
        />
      </div>
    </section>
  );
}

function Conversation({
  storageKey,
  initial,
  previewMeeting,
  tabs,
  ai,
  search,
  onSend,
}: {
  storageKey: string;
  initial: Message[];
  previewMeeting: boolean;
  tabs: ChatTabs;
  ai?: ChatAssistant;
  search: string | null;
  onSend: () => void;
}) {
  const { draft, write, recent, field, direct } = tabs;
  // The simulated meeting is visible even if the channel was visited before.
  // Only messages the user sends are added to the saved channel history.
  const [preview] = useState(() => (previewMeeting ? initial : []));
  const [stored, save] = useStored<Message[]>(
    storageKey,
    previewMeeting ? [] : initial,
  );
  const messages = useMemo(() => {
    const history = stored.map((line) => {
      const text = displaySummaryNames(line.text);
      return line.text === text ? line : { ...line, text };
    });
    if (!preview.length) return history;
    const examples = preview.filter(
      (line) =>
        !stored.some((m) => m.author === line.author && m.text === line.text),
    );
    return [...history, ...examples].sort((a, b) => a.at - b.at);
  }, [stored, preview]);
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    recent.current = messages.slice(-20);
  }, [recent, messages]);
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
  function send() {
    const text = draft.trim();
    if (!text) return;
    const message = { author: 0, text, at: Date.now() };
    save((old) => [...old, message]);
    write("");
    onSend();
    field.current?.focus();
  }
  return (
    <>
      <div
        className="conversation"
        data-meeting={previewMeeting || undefined}
        ref={log}
        role="log"
        aria-label="메시지 목록"
      >
        {!visible.length && (
          <div className="no-messages">
            {direct !== null && !term ? (
              <Glyph id={direct} size={68} />
            ) : (
              <MessageCircle size={30} />
            )}
            <b>
              {term
                ? "일치하는 메시지가 없어요"
                : (direct === null ? "# " : "") + tabs.name}
            </b>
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
                  <p>
                    {previewMeeting && m.text.includes(myMention)
                      ? m.text.split(myMention).map((part, index) => (
                          <span key={index}>
                            {index > 0 && (
                              <mark className="chat-mention">{myMention}</mark>
                            )}
                            {part}
                          </span>
                        ))
                      : m.text}
                  </p>
                  {ai && (
                    <button
                      className="ask-about"
                      type="button"
                      title="이 메시지를 AI에게 묻기"
                      aria-label="이 메시지를 AI에게 묻기"
                      onClick={() =>
                        ai.launch({
                          name: mine ? "나" : people[m.author].name,
                          text: m.text,
                        })
                      }
                    >
                      <Sparkles size={15} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="chat-entry">
        <Composer
          field={field}
          value={draft}
          write={write}
          placeholder={
            tabs.name +
            (direct === null ? "에 메시지 보내기" : "에게 메시지 보내기")
          }
          label="채팅 메시지"
          submitLabel="메시지 보내기"
          submit={send}
        />
      </div>
    </>
  );
}
