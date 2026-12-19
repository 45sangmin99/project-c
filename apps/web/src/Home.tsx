import { useState, type Dispatch, type SetStateAction } from "react";
import {
  Plus,
  MessageCircle,
  ChevronRight,
  Users,
  ArrowRight,
} from "lucide-react";
import {
  people,
  presence,
  normalize,
  type Room,
} from "../../../packages/core/catalog";
import { Wheel } from "../../../packages/ui/Wheel";
import { FriendProfile } from "./FriendProfile";
import { Brand, Glyph, Prompt, Modal } from "./shared";
type Selection = { friends: number; servers: number };
type Props = {
  rooms: Room[];
  selection: Selection;
  select: Dispatch<SetStateAction<Selection>>;
  create: (name: string) => void;
  enter: (r: Room) => void;
};
const friends = people.slice(1);
export function Home({ rooms, selection, select, create, enter }: Props) {
  const [dialog, show] = useState<"create" | "members" | null>(null);
  const [viewingFriend, setViewingFriend] = useState(false);
  const user = friends[selection.friends];
  const [name, setName] = useState("");
  const room = rooms[selection.servers] || rooms[0];
  const group = room.voice.length ? room.voice : room.members;
  const close = () => show(null);
  function add() {
    setName("");
    show("create");
  }
  function friend(id: number) {
    select((s) => ({ ...s, friends: id - 1 }));
    setViewingFriend(true);
    close();
  }
  function person(id: number) {
    return (
      <button className="option" key={id} onClick={() => friend(id)}>
        <Glyph id={id} size={32} />
        {people[id].name}
        <small>{presence(id)}</small>
      </button>
    );
  }
  function server(r: Room) {
    return (
      <button key={r.id} className="option" onClick={() => enter(r)}>
        <Glyph server id={r.art} size={32} />
        {r.name}
        <small>
          {r.voice.length ? "대화 중 " + r.voice.length + "명" : "서버 입장"}
        </small>
        <ChevronRight size={16} />
      </button>
    );
  }
  function query(input: string) {
    const q = normalize(input);
    if (/서버(추가|만들)/.test(q)) {
      add();
      return;
    }
    if (/게임추천|게임라운지/.test(q)) {
      enter(room);
      return;
    }
    const found = rooms.filter((r) =>
      q.includes("대화중") || q.includes("통화중")
        ? r.voice.length
        : ["서버", "내서버", "서버목록"].includes(q) ||
          normalize(r.name).includes(q),
    );
    const users = friends.filter((p) =>
      q.includes("온라인")
        ? p.id <= 10
        : ["친구", "친구목록"].includes(q) || p.name.includes(q),
    );
    return found.length + users.length ? (
      <>
        {found.map(server)}
        {users.map((p) => person(p.id))}
      </>
    ) : (
      <p>일치하는 친구나 서버가 없어요. 이름을 다시 확인해 주세요.</p>
    );
  }
  return (
    <div className="home">
      <header>
        <h2>
          친구 <span>{friends.length}</span>
        </h2>
        <Brand />
        <h2>
          서버 <span>{rooms.length}</span>
          <button className="circle" aria-label="서버 추가" onClick={add}>
            <Plus size={17} />
          </button>
        </h2>
      </header>
      <main>
        <section className="dial left">
          <Wheel
            label="친구 목록"
            items={friends.map((p) => ({ title: p.name, art: p.id }))}
            selected={selection.friends}
            select={(i) => select((s) => ({ ...s, friends: i }))}
            openOnClick
            open={(i) => friend(i + 1)}
          />
        </section>
        <section className="dial right">
          <Wheel
            right
            label="서버 목록"
            items={rooms.map((r) => ({ title: r.name, art: r.art }))}
            selected={selection.servers}
            select={(i) => {
              setViewingFriend(false);
              select((s) => ({ ...s, servers: i }));
            }}
            open={(i) =>
              viewingFriend ? setViewingFriend(false) : enter(rooms[i])
            }
          />
        </section>
        {viewingFriend ? (
          <FriendProfile
            user={user}
            sharedRooms={rooms.filter((r) => r.members.includes(user.id))}
            enter={enter}
            onClose={() => setViewingFriend(false)}
          />
        ) : (
          <section className="spot" aria-live="polite" aria-label="선택한 서버">
            <div key={room.id} className="present">
              <button
                className="stack"
                onClick={() => show("members")}
                aria-label="서버 멤버 보기"
              >
                {group.length ? (
                  group
                    .slice(0, 3)
                    .map((id) => <Glyph key={id} id={id} size={59} />)
                ) : (
                  <Glyph id={room.art} server size={67} />
                )}
              </button>
              <h1>{room.name}</h1>
              <button className="members-link" onClick={() => show("members")}>
                {room.voice.length ? (
                  <>
                    <i className="online" />
                    {room.voice.length}명 대화 중
                  </>
                ) : (
                  <>
                    <Users size={16} />
                    멤버 {room.members.length + 1}명
                  </>
                )}
                <ChevronRight size={15} />
              </button>
            </div>
            <button className="primary join" onClick={() => enter(room)}>
              <MessageCircle size={18} />
              서버 입장
              <ArrowRight size={16} />
            </button>
          </section>
        )}
      </main>
      <Prompt
        submit={query}
        hints={[
          "온라인 친구 보여줘",
          "대화 중인 서버",
          "친구 목록",
          "서버 추가",
        ]}
        placeholder="친구나 서버를 찾아보세요"
      />
      {dialog === "create" && (
        <Modal title="서버 추가" onClose={close}>
          <form
            className="edit"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                setViewingFriend(false);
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
            민준 <small>나</small>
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
