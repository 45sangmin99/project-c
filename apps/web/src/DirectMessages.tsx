import { useState, useEffect } from "react";
import { LockKeyhole, Search } from "lucide-react";
import { people, type Room } from "../../../packages/core/catalog";
import { useStored } from "./shared";
import { Chat, useChatTabs } from "./Chat";
import { FriendList, online } from "./FriendList";

function Thread({ id }: { id: number }) {
  const tabs = useChatTabs(id);
  return (
    <Chat
      tabs={tabs}
      showFriends={() => {
        location.hash = "/dm";
      }}
    />
  );
}

export function DirectMessages({
  rooms,
  person,
}: {
  rooms: Room[];
  person: number;
}) {
  const [filter, search] = useState("");
  const [last, setLast] = useStored("lastDM", 1);
  useEffect(() => {
    if (person) setLast(person);
  }, [person, setLast]);
  const current = person || (last > 0 && people[last] ? last : 1);
  return (
    <div className="dm-layout" data-thread={!!person}>
      <aside className="dm-sidebar" aria-label="친구 목록">
        <header>
          <h1>개인 DM</h1>
          <span>
            <i className="online" /> {online}명 접속
          </span>
        </header>
        <label className="dm-search">
          <Search size={17} />
          <input
            type="search"
            aria-label="친구 검색"
            placeholder="친구 검색"
            value={filter}
            onChange={(e) => search(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") search("");
            }}
          />
        </label>
        <div className="home-scroll-friends">
          <FriendList
            rooms={rooms}
            selected={current}
            filter={filter}
            pick={(id) => {
              location.hash = "/dm/" + id;
            }}
          />
        </div>
        <div className="dm-note">
          <LockKeyhole size={14} />이 기기에만 저장돼요
        </div>
      </aside>
      <main className="chat-slot">
        <Thread key={current} id={current} />
      </main>
    </div>
  );
}
