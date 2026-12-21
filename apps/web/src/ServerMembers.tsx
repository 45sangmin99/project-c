import { Volume2 } from "lucide-react";
import { people, presence, type Room } from "../../../packages/core/catalog";
import { Face } from "./HomeFeed";
import type { VoiceState } from "./Voice";

export function ServerMembers({
  room,
  voice,
}: {
  room: Room;
  voice: VoiceState;
}) {
  const ids = [0, ...room.members];
  const groups = [
    {
      title: "온라인",
      members: ids.filter((id) => presence(id) !== "오프라인"),
    },
    {
      title: "오프라인",
      members: ids.filter((id) => presence(id) === "오프라인"),
    },
  ];
  return (
    <div className="member-list">
      {groups.map(
        ({ title, members }) =>
          members.length > 0 && (
            <div key={title} className="home-group">
              <h3>
                {title} · {members.length}
              </h3>
              {members.map((id) => {
                const name = people[id].name;
                const channel = voice.all.find((c) => c.ids.includes(id));
                const info = (
                  <>
                    <Face id={id} status />
                    <b>
                      {name}
                      {!id && " (나)"}
                    </b>
                    <small>
                      {channel && <Volume2 size={14} />}
                      {channel?.name ?? presence(id)}
                    </small>
                  </>
                );
                return id === 0 ? (
                  <div key={id} className="home-person">
                    {info}
                  </div>
                ) : (
                  <a
                    key={id}
                    className="home-person"
                    href={"#/dm/" + id}
                    aria-label={name + " 개인 DM"}
                    title={name + "님에게 메시지 보내기"}
                  >
                    {info}
                  </a>
                );
              })}
            </div>
          ),
      )}
    </div>
  );
}
