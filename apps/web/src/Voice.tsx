import { Fragment, useState } from "react";
import {
  Headphones,
  HeadphoneOff,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
} from "lucide-react";
import { people, type Room } from "../../../packages/core/catalog";
import { Glyph } from "./shared";

const channels = [
  { id: "lobby", name: "수다방" },
  { id: "music", name: "음악 감상" },
  { id: "general", name: "일반 음성" },
  { id: "game-1", name: "게임방 1" },
  { id: "game-2", name: "게임방 2" },
];

export function Voice({
  room,
  history,
}: {
  room: Room;
  history: (id: number) => void;
}) {
  const [active, join] = useState<string | null>(null);
  const [muted, mute] = useState(false),
    [deaf, deafen] = useState(false);
  const audioOff = muted || deaf;
  return (
    <section className="rail room" aria-label="음성 채널">
      {channels.map((channel) => {
        const general = channel.id === "general";
        const here = active === channel.id;
        const members = general ? room.voice : [];
        const ids = here ? [0, ...members] : members;
        const preview = general && active === null;
        return (
          <Fragment key={channel.id}>
            <button
              className="voice-channel"
              aria-label={channel.name + " 음성 채널"}
              aria-description={ids.length + "명 참여 중"}
              data-occupied={ids.length > 0}
              aria-pressed={here}
              title={here ? "참여 중" : channel.name + " 입장"}
              onClick={() => join(channel.id)}
            >
              <Volume2 size={17} />
              <span>{channel.name}</span>
              <span className="voice-count" id={general ? "count" : undefined}>
                {ids.length}
              </span>
            </button>
            {(preview || ids.length > 0) && (
              <div
                className={
                  here || preview ? "voice-detail current" : "voice-detail"
                }
                role="group"
                aria-label={channel.name + " 참여자"}
              >
                <Participants
                  ids={ids}
                  speaker={members[0]}
                  audioOff={audioOff}
                  history={history}
                />
                {here && (
                  <div
                    className="controls"
                    role="group"
                    aria-label={channel.name + " 음성 설정"}
                  >
                    <button
                      aria-pressed={audioOff}
                      aria-label={audioOff ? "마이크 켜기" : "마이크 끄기"}
                      onClick={() => {
                        mute(!audioOff);
                        deafen(false);
                      }}
                    >
                      {audioOff ? <MicOff size={19} /> : <Mic size={19} />}
                    </button>
                    <button
                      aria-pressed={deaf}
                      aria-label={deaf ? "소리 켜기" : "소리 끄기"}
                      onClick={() => deafen(!deaf)}
                    >
                      {deaf ? (
                        <HeadphoneOff size={19} />
                      ) : (
                        <Headphones size={19} />
                      )}
                    </button>

                    <button
                      id="leave"
                      aria-label="음성 채널 나가기"
                      title="음성 채널 나가기"
                      onClick={() => {
                        join(null);
                        mute(false);
                        deafen(false);
                      }}
                    >
                      <PhoneOff size={19} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </Fragment>
        );
      })}
    </section>
  );
}
function Participants({
  ids,
  speaker,
  audioOff,
  history,
}: {
  ids: number[];
  speaker: number | undefined;
  audioOff: boolean;
  history: (id: number) => void;
}) {
  return (
    <div className="participants">
      {ids.map((id) => {
        const speaking = id === speaker,
          quiet = id === 0 ? audioOff : id === 3;
        return (
          <button
            key={id}
            className={speaking ? "speaking" : ""}
            onClick={() => history(id)}
          >
            <span className="portrait">
              <Glyph id={id} size={32} />
            </span>
            <span>
              {people[id].name}
              {id === 0 && <span className="me">나</span>}
              <small>{people[id].tags.slice(0, 2).join(" · ")}</small>
            </span>
            {speaking ? (
              <span className="wave" aria-label="말하는 중">
                <b />
                <b />
                <b />
                <b />
              </span>
            ) : (
              <span className="state">
                {quiet ? <MicOff size={16} /> : <Mic size={16} />}
              </span>
            )}
          </button>
        );
      })}
      {!ids.length && (
        <small className="vacant">아직 참여한 사람이 없어요.</small>
      )}
    </div>
  );
}
