import {
  people,
  presence,
  normalize,
  type Room,
} from "../../../packages/core/catalog";
import { Face, previews } from "./HomeFeed";
export const friends = people.slice(1);
const groups = [
  {
    title: "지금 부를 수 있는 친구",
    users: friends.filter(
      (p) => !["오프라인", "음성 대화 중"].includes(presence(p.id)),
    ),
  },
  {
    title: "방에 있는 친구",
    users: friends.filter((p) => presence(p.id) === "음성 대화 중"),
  },
  {
    title: "오프라인",
    users: friends.filter((p) => presence(p.id) === "오프라인"),
  },
];
export const online = friends.length - groups[2].users.length;

export function FriendList({
  rooms,
  selected,
  pick,
  filter = "",
}: {
  rooms: Room[];
  selected?: number;
  pick: (id: number) => void;
  filter?: string;
}) {
  const term = normalize(filter);
  const filtered = groups
    .map((group) => ({
      ...group,
      users: group.users.filter((p) => normalize(p.name).includes(term)),
    }))
    .filter((g) => g.users.length);
  if (!filtered.length)
    return <p className="people-empty">일치하는 친구가 없어요.</p>;

  return filtered.map(({ title, users }) => (
    <div className="home-group" key={title}>
      <h3>{title}</h3>
      {users.map(({ id, name }) => {
        const channel = previews.find((p) =>
          rooms[p.server].voice.includes(id),
        );
        const status = channel
          ? channel.name +
            (channel.scene && rooms[channel.server].voice[0] === id
              ? ", 화면 공유 중"
              : "")
          : presence(id);
        return (
          <button
            className="home-person"
            key={id}
            aria-label={name + ", " + status}
            title={name + " · " + status}
            aria-pressed={selected === id}
            onClick={() => pick(id)}
          >
            <Face id={id} status />
            <b>{name}</b>
            <small>{status}</small>
          </button>
        );
      })}
    </div>
  ));
}
