import { useEffect, type RefObject, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Hash,
  Search,
  Users,
  Volume2,
} from "lucide-react";
import {
  activity,
  rooms as catalogRooms,
  people,
  normalize,
  presence,
  type Room,
} from "../../../packages/core/catalog";
import type { ChatLine } from "../../../packages/core/assistant";
import { host } from "../../../packages/platform/host";
import { chatKey, initialMessages, type ChatTabs } from "./Chat";
import { meetingChannel } from "../../../packages/core/meeting";
import { Glyph } from "./shared";
import type { VoiceState } from "./Voice";

const titles = {
  friends: "친구",
  online: "온라인 친구",
  channels: "참여 중인 채널",
  explore: "채널 탐색",
  members: "멤버 목록",
  activity: "다른 서버 활동",
  search: "통합 검색",
};
type DirectoryPage = keyof typeof titles;
export type ServerPage =
  "agent" | "messages" | "screen" | "documents" | DirectoryPage;

export const friends = people.slice(1);
export const onlineFriends = friends.filter(
  (p) => !["자리 비움", "오프라인"].includes(presence(p.id)),
);

type Props = {
  field: RefObject<HTMLInputElement | null>;
  page: DirectoryPage;
  go: (next: ServerPage) => void;
  query: string;
  change: (value: string) => void;
  room: Room;
  voice: VoiceState;
  tabs: ChatTabs;
  message: (id: number) => void;
  history: (id: number) => void;
  preview: (item: (typeof activity)[number]) => void;
};

function storedHit(
  key: string,
  fallback: ChatLine[],
  term: string,
  includePreview = false,
) {
  if (!term) return;
  try {
    const raw = host.read("nook." + key);
    const stored: ChatLine[] = raw === null ? [] : JSON.parse(raw);
    const lines = includePreview
      ? [...fallback, ...stored]
      : raw === null
        ? fallback
        : stored;
    return lines
      .slice()
      .reverse()
      .find((m) => normalize(m.text).includes(term))?.text;
  } catch {
    return;
  }
}

export function Directory({
  field,
  page,
  go,
  query,
  change,
  room,
  voice,
  tabs,
  message,
  history,
  preview,
}: Props) {
  const term = normalize(query);
  const matches = (name: string) => normalize(name).includes(term);
  const isFriends = page === "friends" || page === "online";
  const isSearch = page === "search";
  const explore =
    page === "explore" || page === "members" || page === "activity";
  useEffect(() => {
    if (isSearch) field.current?.focus();
  }, [isSearch, field]);
  const results: ReactNode[] = [];
  function row(
    key: string,
    icon: ReactNode,
    name: string,
    detail: string,
    open: () => void,
    active = false,
  ) {
    results.push(
      <button
        className="directory-row"
        key={key}
        onClick={open}
        aria-current={active ? "true" : undefined}
      >
        {icon}
        <span>
          <b>{name}</b>
          <small>{detail}</small>
        </span>
        <ChevronRight size={17} />
      </button>,
    );
  }
  if (isFriends || isSearch) {
    const list = page === "online" ? onlineFriends : friends;
    for (const person of list) {
      const hit = isSearch && storedHit("direct." + person.id, [], term);
      if (matches(person.name) || hit)
        row(
          "friend" + person.id,
          <Glyph id={person.id} size={40} />,
          person.name,
          hit || presence(person.id),
          () => message(person.id),
        );
    }
  }
  if (isSearch || page === "explore") {
    for (const tab of tabs.channels) {
      const hit =
        isSearch &&
        storedHit(
          chatKey(room, tab),
          initialMessages(room, tab),
          term,
          tab.id === meetingChannel.id,
        );
      if (matches(tab.name) || hit)
        row(tab.id, <Hash />, tab.name, hit || "채팅 채널", () => {
          tabs.setChannel(tab);
          tabs.openDirect(null);
          go("messages");
        });
    }
  }
  if (isSearch || page === "channels" || page === "explore") {
    const list =
      page === "explore"
        ? voice.all.slice().sort((a, b) => b.ids.length - a.ids.length)
        : voice.all;
    for (const channel of list) {
      const { id, name, ids, here } = channel;
      if (!matches(name)) continue;
      const detail =
        (here ? "참여 중 · " : "음성 채널 · ") +
        (ids.length
          ? ids.map((uid) => people[uid].name).join(", ")
          : "참여자 없음");
      row("voice" + id, <Volume2 />, name, detail, () => voice.join(id), here);
    }
  }
  if (page === "members") {
    for (const id of [0, ...room.members]) {
      const person = people[id];
      if (matches(person.name))
        row(
          "person" + id,
          <Glyph id={id} size={40} />,
          person.name + (id === 0 ? " (나)" : ""),
          id === 0 && voice.active ? "음성 대화 중" : presence(id),
          () => history(id),
        );
    }
  }
  if (isSearch || page === "activity") {
    for (const item of activity) {
      const target = catalogRooms[item.room];
      const line = people[item.uid].name + " · " + item.game;
      if (target.id !== room.id && (matches(target.name) || matches(line)))
        row(
          target.id,
          <Glyph server id={target.art} size={40} />,
          target.name,
          line,
          () => preview(item),
        );
    }
  }

  return (
    <section className="server-directory" aria-label={titles[page]}>
      <div className="directory-heading">
        <button
          className="circle"
          aria-label="RAON으로 돌아가기"
          onClick={() => go("agent")}
        >
          <ChevronLeft size={20} />
        </button>
        <h2>{titles[page]}</h2>
        {isFriends && (
          <button
            className="directory-action"
            onClick={() => go(page === "friends" ? "online" : "friends")}
          >
            <Users size={16} />
            {page === "friends" ? "온라인 친구" : "전체 친구"}
          </button>
        )}
        {page === "channels" && (
          <button
            className="directory-action"
            onClick={() => voice.create(true)}
          >
            채널 만들기
          </button>
        )}
      </div>
      {explore && (
        <nav aria-label="서버 정보" className="directory-tabs">
          {(["explore", "activity", "members"] as const).map((key) => (
            <button
              key={key}
              aria-current={page === key ? "page" : undefined}
              onClick={() => go(key)}
            >
              {titles[key]}
            </button>
          ))}
        </nav>
      )}
      <label className="server-search">
        <Search size={18} />
        <input
          ref={field}
          type="search"
          value={query}
          placeholder={
            isSearch
              ? "친구, 채널, 메시지, 서버 활동 검색"
              : titles[page] + " 검색"
          }
          aria-label={titles[page] + "에서 검색"}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <div className="directory-list" key={page} tabIndex={0}>
        {results.length ? results : <p>검색 결과가 없어요.</p>}
      </div>
    </section>
  );
}
