import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ChevronRight } from "lucide-react";
import {
  people,
  presence,
  normalize,
  type Room,
} from "../../../packages/core/catalog";
import { FriendProfile } from "./FriendProfile";
import { HomeAgent } from "./HomeAgent";
import { Glyph, Modal } from "./shared";
import { previews, RoomStrip } from "./HomeFeed";
import { Briefing, useWelcomeBriefing } from "./Briefing";
import { briefMessages } from "./briefMessages";
import {
  meetingChannel,
  meetingLink,
  meetingRoom,
} from "../../../packages/core/meeting";
import { highlightsFor } from "./Highlights";
import { SocialPanel, PanelButtons, useSocialPanel } from "./SocialPanel";

import { HomeRail } from "./HomeRail";
import { DirectMessages } from "./DirectMessages";
import { FriendList, online, friends } from "./FriendList";

type Selection = { friends: number; servers: number };
type Props = {
  rooms: Room[];
  direct?: number;
  selection: Selection;
  select: Dispatch<SetStateAction<Selection>>;
  create: (name: string) => void;
  enter: (r: Room) => void;
};
type Dialog = "create" | "members" | "rooms";
export function Home({
  direct,
  rooms,
  selection,
  select,
  create,
  enter,
}: Props) {
  const [dialog, show] = useState<Dialog | null>(null);
  const [profile, setProfile] = useState<"view" | "draft" | null>(null);
  const panel = useSocialPanel();
  const [agent, openAgent] = useState(false);
  const clips = highlightsFor(rooms);
  const briefing = useWelcomeBriefing(direct === undefined);
  const [name, setName] = useState("");
  const room = rooms[selection.servers] || rooms[0];
  const user = friends[selection.friends];
  const close = () => {
    show(null);
    panel.close();
  };
  const move = useRef<(direction: number) => void>(null);
  const main = useRef<HTMLElement>(null);
  function home() {
    openAgent(false);
    setProfile(null);
    main.current?.scrollTo(0, 0);
    close();
  }
  function add() {
    setName("");
    show("create");
  }
  function friend(id: number, draft = false) {
    openAgent(false);
    select((s) => ({ ...s, friends: id - 1 }));
    setProfile(draft ? "draft" : "view");
    main.current?.scrollTo(0, 0);
    close();
  }
  function members(r: Room) {
    select((s) => ({ ...s, servers: rooms.indexOf(r) }));
    show("members");
  }
  const friendList = (
    <FriendList
      rooms={rooms}
      selected={profile ? user.id : undefined}
      pick={friend}
    />
  );
  function person(id: number) {
    return (
      <button className="option" key={id} onClick={() => friend(id)}>
        <Glyph id={id} size={32} />
        {people[id].name}
        <small>{presence(id)}</small>
      </button>
    );
  }
  function server(r: Room, label?: string) {
    return (
      <button key={r.id} className="option" onClick={() => enter(r)}>
        <Glyph server id={r.art} size={32} />
        {label ?? r.name}
        <small>
          {label
            ? r.name
            : r.voice.length
              ? "대화 중 " + r.voice.length + "명"
              : "서버 입장"}
        </small>
        <ChevronRight size={16} />
      </button>
    );
  }
  function openBrief(index: number) {
    const item = briefMessages[index];
    if (item.meeting) location.hash = meetingLink;
    else if (item.clips) panel.show("clips");
    else friend(item.author, true);
  }
  function query(input: string) {
    const q = normalize(input.replace(/^\//, ""));
    const numbered =
      /^(\d+)번(?:보여줘|열어줘|(?:([a-z가-힣]+)에게)?답장(?:하기)?)?$/.exec(q);
    const index = Number(numbered?.[1]) - 1;
    const target = q.replace(/(?:에)?(?:들어가줘|입장|참여해줘)$/, "");
    const preview = previews.find(
      (p) =>
        target === normalize(p.name) ||
        target === normalize(rooms[p.server].name),
    );
    if (/^서버(추가|만들기|만들어줘)$/.test(q)) add();
    else if (
      target === normalize(meetingChannel.name) ||
      target === "제주여행회의"
    )
      location.hash = meetingLink;
    else if (target === "여행서버" || target === "제주여행서버")
      enter(meetingRoom);
    else if (target === "게임서버") enter(rooms[0]);
    else if (/^(다음|이전)(방|서버)(보여줘)?$/.test(q)) {
      if (profile) show("rooms");
      else {
        openAgent(false);
        requestAnimationFrame(() =>
          move.current?.(q.startsWith("다음") ? 1 : -1),
        );
      }
    } else if (/^(활동중인서버|열려있는방|방목록)(다?보여줘)?$/.test(q))
      show("rooms");
    else if (
      numbered &&
      briefMessages[index] &&
      (!numbered[2] ||
        numbered[2] === normalize(people[briefMessages[index].author].name))
    )
      openBrief(index);
    else if (/^(어젯밤클립|하이라이트|ai하이라이트)(보여줘)?$/.test(q))
      panel.show("clips");
    else if (preview) enter(rooms[preview.server]);
    else if (
      input.startsWith("/") ||
      /^(온라인친구|친구목록|친구|내서버|서버목록|서버|대화중인서버|통화중인서버)(보여줘)?$/.test(
        q,
      ) ||
      rooms.some((r) => normalize(r.name) === q) ||
      friends.some((p) => normalize(p.name) === q)
    )
      return search(q.replace(/보여줘$/, ""));
    else return undefined;
    return null;
  }
  function search(q: string) {
    const found = rooms.filter((r) =>
      q.includes("대화중") || q.includes("통화중")
        ? r.voice.length
        : ["서버", "내서버", "서버목록"].includes(q) ||
          normalize(r.name).includes(q),
    );
    const users = friends.filter((p) =>
      q.includes("온라인")
        ? !["오프라인", "자리 비움"].includes(presence(p.id))
        : ["친구", "친구목록"].includes(q) || normalize(p.name).includes(q),
    );
    return found.length + users.length ? (
      <>
        {found.map((r) => server(r))}
        {users.map((p) => person(p.id))}
      </>
    ) : (
      <p>일치하는 친구나 서버가 없어요. 이름을 다시 확인해 주세요.</p>
    );
  }
  return (
    <div
      className={direct !== undefined ? "dashboard dm-screen" : "dashboard"}
      data-folded={panel.folded}
    >
      <HomeRail
        rooms={rooms}
        add={add}
        enter={enter}
        direct={direct !== undefined}
      >
        {direct === undefined && <PanelButtons state={panel} />}
      </HomeRail>
      {direct !== undefined ? (
        <DirectMessages rooms={rooms} person={direct} />
      ) : (
        <>
          <div className="home-center">
            <main ref={main} hidden={agent}>
              {profile ? (
                <FriendProfile
                  key={user.id + profile}
                  user={user}
                  openDraft={profile === "draft"}
                  sharedRooms={rooms.filter((r) => r.members.includes(user.id))}
                  enter={enter}
                  onClose={home}
                />
              ) : (
                <div className="home-content">
                  <RoomStrip
                    ref={move}
                    rooms={rooms}
                    enter={enter}
                    members={members}
                    more={() => show("rooms")}
                  />
                  <Briefing
                    {...briefing}
                    clips={clips.length}
                    open={openBrief}
                  />
                </div>
              )}
            </main>
            <HomeAgent
              open={agent}
              toggle={openAgent}
              command={query}
              viewingProfile={!!profile}
            />
          </div>
          <SocialPanel
            state={panel}
            clips={clips}
            label="친구"
            count={online}
            enter={enter}
            covered={dialog !== null || !!briefing.playing}
          >
            {friendList}
          </SocialPanel>
        </>
      )}
      {dialog === "rooms" && (
        <Modal title="활동 중인 서버" onClose={close}>
          {previews.map((p) => server(rooms[p.server], p.name))}
        </Modal>
      )}
      {dialog === "create" && (
        <Modal title="서버 추가" onClose={close}>
          <form
            className="edit"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                setProfile(null);
                create(name.trim());
                close();
              }
            }}
          >
            <input
              autoFocus
              aria-label="서버 이름"
              placeholder="새 서버의 이름"
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
            />
            <small>이 기기에 저장돼요.</small>
            <button disabled={!name.trim()} className="primary">
              만들기
            </button>
          </form>
        </Modal>
      )}
      {dialog === "members" && (
        <Modal title={room.name} onClose={close}>
          <p>
            멤버 {room.members.length + 1}명 · 음성 참여 {room.voice.length}명
          </p>
          <div className="option">
            <Glyph id={0} size={32} />
            {people[0].name} <small>나</small>
          </div>
          {room.members.map(person)}
          <button className="primary fill" onClick={() => enter(room)}>
            서버 입장
          </button>
        </Modal>
      )}
    </div>
  );
}
