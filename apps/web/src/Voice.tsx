import { useLayoutEffect, useRef, useState } from "react";
import {
  Headphones,
  HeadphoneOff,
  Mic,
  MicOff,
  MonitorPlay,
  PhoneOff,
  Volume2,
} from "lucide-react";
import { people, voiceTopics, type Room } from "../../../packages/core/catalog";
import { Glyph, Modal, useStored } from "./shared";
import {
  meetingChannel,
  meetingLink,
  meetingRoom,
  presenter,
} from "../../../packages/core/meeting";
import { useMeeting } from "./MeetingSession";
import { Odin } from "./Odin";

type Channel = { id: string; name: string };
const defaultTopics = [
  "일반 음성",
  "수다방",
  "음악 감상",
  "게임방 1",
  "게임방 2",
];

export function useVoice(room: Room) {
  const [extra, save] = useStored<Channel[]>("voice." + room.id, []);
  const { coordination } = useMeeting();
  const meeting = room.id === meetingRoom.id && !coordination;
  const [selected, join] = useState<string | null>(() =>
    meeting && location.hash === meetingLink ? meetingChannel.id : null,
  );
  const active = selected === meetingChannel.id && !meeting ? null : selected;
  const [muted, mute] = useState(false);
  const [deaf, deafen] = useState(false);
  const [creating, create] = useState(false);
  const topics = voiceTopics[room.id] ?? defaultTopics;
  const base = topics.map((name, index) => ({ id: "voice-" + index, name }));
  if (meeting) base.unshift(meetingChannel);
  const liveChannel = base[0].id;
  const all = [...base, ...extra].map((channel) => {
    const others = channel.id === liveChannel ? room.voice : [];
    const here = active === channel.id;
    return { ...channel, here, ids: here ? [0, ...others] : others };
  });
  function add(name: string) {
    save([...extra, { id: crypto.randomUUID(), name }]);
    create(false);
  }
  return {
    all,
    active,
    join,
    muted: muted || deaf,
    mute,
    deaf,
    deafen,
    creating,
    create,
    add,
  };
}

export type VoiceState = ReturnType<typeof useVoice>;

export function AudioControls({
  voice,
  onLeave,
}: {
  voice: VoiceState;
  onLeave?: () => void;
}) {
  const { active, join, muted, mute, deaf, deafen } = voice;
  return (
    <div className="audio-controls" role="group" aria-label="음성 설정">
      <button
        aria-pressed={muted}
        aria-label={muted ? "마이크 켜기" : "마이크 끄기"}
        title={muted ? "마이크 켜기" : "마이크 끄기"}
        onClick={() => {
          mute(!muted);
          deafen(false);
        }}
      >
        {muted ? <MicOff /> : <Mic />}
      </button>
      <button
        aria-pressed={deaf}
        aria-label={deaf ? "소리 켜기" : "소리 끄기"}
        title={deaf ? "소리 켜기" : "소리 끄기"}
        onClick={() => deafen(!deaf)}
      >
        {deaf ? <HeadphoneOff /> : <Headphones />}
      </button>
      {active && (
        <button
          className="leave-voice"
          aria-label="음성 채널 나가기"
          title="음성 채널 나가기"
          onClick={() => {
            join(null);
            mute(false);
            deafen(false);
            onLeave?.();
          }}
        >
          <PhoneOff />
        </button>
      )}
    </div>
  );
}

export function Voice({
  voice,
  history,
  share,
}: {
  voice: VoiceState;
  history: (id: number) => void;
  share: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const count = useRef(voice.all.length);
  useLayoutEffect(() => {
    const channels = list.current!;
    const added = voice.all.length > count.current;
    count.current = voice.all.length;
    const row = added
      ? channels.lastElementChild
      : channels.querySelector('[aria-pressed="true"]')?.parentElement;
    const container = channels.closest(".server-sections");
    if (!row || !container) return;
    // Keep the outer page still when joining from the directory on mobile.
    const bounds = container.getBoundingClientRect();
    const target = row.getBoundingClientRect();
    if (target.top < bounds.top || target.height >= bounds.height)
      container.scrollTop += target.top - bounds.top;
    else if (target.bottom > bounds.bottom)
      container.scrollTop += target.bottom - bounds.bottom;
  }, [voice.active, voice.all.length]);
  return (
    <div className="voice-list" ref={list} aria-label="음성 채널" role="group">
      {voice.all.map(({ id, name, here, ids }) => (
        <div key={id}>
          <button
            className="server-row voice-channel"
            aria-pressed={here}
            aria-label={name + " 음성 채널"}
            aria-description={ids.length + "명 참여 중"}
            title={here ? "참여 중" : name + " 입장"}
            onClick={() => voice.join(id)}
          >
            <Volume2 />
            <span>{name}</span>
            {id === meetingChannel.id && (
              <span className="meeting-duration">30분째</span>
            )}
            <span className="voice-count">{ids.length}</span>
          </button>
          {ids.length > 0 && (
            <div
              className="voice-people"
              role="group"
              aria-label={name + " 참여자"}
            >
              {ids.map((uid) => {
                const presenting =
                  id === meetingChannel.id && uid === presenter.id;
                return (
                  <div
                    key={uid}
                    className={presenting ? "voice-sharing" : undefined}
                  >
                    <button onClick={() => history(uid)}>
                      <Glyph id={uid} size={18} />
                      <span>
                        {people[uid].name}
                        {uid === 0 && " (나)"}
                      </span>
                      {id === meetingChannel.id && uid === 8 && (
                        <span className="meeting-wave" aria-label="발화 중">
                          <i />
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                      {uid === 0 && voice.muted ? <MicOff size={13} /> : null}
                    </button>
                    {presenting && (
                      <button
                        className="live-badge"
                        aria-label={presenter.name + "의 화면 공유 보기"}
                        onClick={share}
                      >
                        <MonitorPlay size={13} /> 공유 중
                      </button>
                    )}
                  </div>
                );
              })}
              {id === meetingChannel.id && <Odin />}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function NewChannel({ voice }: { voice: VoiceState }) {
  const [value, change] = useState("");
  const name = value.trim();
  const duplicate = voice.all.some(
    (c) => c.name.toLowerCase() === name.toLowerCase(),
  );
  return (
    <Modal title="채널 만들기" onClose={() => voice.create(false)}>
      <form
        className="voice-create"
        onSubmit={(event) => {
          event.preventDefault();
          if (name && !duplicate) voice.add(name);
        }}
      >
        <input
          autoFocus
          required
          maxLength={24}
          aria-label="채널 이름"
          placeholder="음성 채널 이름"
          value={value}
          onChange={(e) => change(e.target.value)}
        />
        <small>
          {duplicate
            ? "이미 있는 채널 이름이에요."
            : "이 서버의 음성 채널로 이 기기에 저장돼요."}
        </small>
        <button type="submit" className="primary" disabled={!name || duplicate}>
          만들기
        </button>
      </form>
    </Modal>
  );
}
