import { useEffect, useRef, useState } from "react";
import {
  Clapperboard,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Heart,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { people, type Room } from "../../../packages/core/catalog";
import { Glyph, Modal, useStored } from "./shared";
import { useReelSlide } from "./useReelSlide";

// Local demo clips, associated with the same rooms used by the server picker.
const highlights = [
  {
    id: "race",
    shares: [
      { server: "room-0", author: 1 },
      { server: "room-9", author: 2 },
    ],
    title: "결승선 앞에서 두 명 추월!",
    time: "오후 11:52",
    likes: 18,
  },
  {
    id: "glide",
    shares: [
      { server: "room-2", author: 6 },
      { server: "room-0", author: 4 },
      { server: "room-10", author: 5 },
    ],
    title: "한 번도 안 놓치고 통과",
    time: "오후 11:35",
    likes: 12,
  },
  {
    id: "comet",
    shares: [
      { server: "room-9", author: 7 },
      { server: "room-0", author: 7 },
      { server: "room-2", author: 7 },
    ],
    title: "마지막 한 발로 트리플 킬",
    time: "오후 10:48",
    likes: 24,
  },
  {
    id: "goal",
    shares: [
      { server: "room-10", author: 3 },
      { server: "room-0", author: 3 },
      { server: "room-2", author: 3 },
    ],
    title: "종료 직전에 터진 역전골",
    time: "오후 10:21",
    likes: 15,
  },
];

export function highlightsFor(rooms: Room[]) {
  // A clip shared in several joined rooms appears only once in the home feed.
  const joined = new Map(rooms.map((room) => [room.id, room]));
  return highlights.flatMap(({ shares, ...clip }) => {
    const share = shares.find((post) => joined.has(post.server));
    if (!share) return [];
    const room = joined.get(share.server)!;
    const path = import.meta.env.BASE_URL + "highlights/" + clip.id;
    return [
      {
        ...clip,
        author: share.author,
        room,
        poster: path + ".webp",
        src: path + ".webm",
      },
    ];
  });
}
type Props = {
  clips: ReturnType<typeof highlightsFor>;
  enter: (room: Room) => void;
  server: boolean;
  expanded: boolean;
  expand: () => void;
  close: () => void;
  visible: boolean;
  covered: boolean;
};

const stamp = (time: number) =>
  Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");

export function Highlights({
  clips,
  server,
  enter,
  expanded,
  expand,
  close,
  visible,
  covered,
}: Props) {
  const [index, setIndex] = useState(0);
  const [muted, mute] = useState(true);
  const [liked, like] = useStored<string[]>("likedClips", []);
  const [paused, pause] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [error, fail] = useState(false);
  const [elapsed, seek] = useState(0);
  const [duration, setDuration] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const { trigger, track, gestures, skipClick, onWheel, move } = useReelSlide(
    index,
    visible && clips.length > 1,
    expanded,
    advance,
  );
  const clip = clips[index] ?? clips[0];

  // Avoid playing hidden videos, including behind the other home dialogs.
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    let onScreen = false;
    const sync = () => {
      if (onScreen && !document.hidden && !paused && !covered) {
        player.play().catch((e) => {
          if (e.name !== "AbortError" && video.current === player) pause(true);
        });
      } else player.pause();
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    observer.observe(player);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      player.pause();
    };
  }, [clip?.id, paused, covered, expanded, visible]);

  if (!visible) return null;
  if (!clip) {
    const empty = (
      <div className="no-highlights">
        <Clapperboard size={32} />
        <p>아직 공유된 하이라이트가 없어요.</p>
      </div>
    );
    return expanded ? (
      <Modal title="AI 하이라이트" onClose={close}>
        {empty}
      </Modal>
    ) : (
      empty
    );
  }
  const favorite = liked.includes(clip.id);
  const soundLabel = muted ? "소리 켜기" : "음소거";
  const playLabel = paused ? "재생" : "일시 정지";

  function advance(step: number) {
    if (clips.length < 2) return;
    seek(0);
    setDuration(0);
    fail(false);
    setIndex((n) => (n + step + clips.length) % clips.length);
  }
  const feed = (
    <section
      className="highlights"
      aria-label="서버에서 공유한 하이라이트"
      onKeyDown={(e) => {
        if (
          e.target instanceof HTMLInputElement ||
          e.altKey ||
          e.metaKey ||
          e.ctrlKey
        )
          return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          move(e.key === "ArrowDown" ? 1 : -1);
        }
      }}
      onWheel={onWheel}
    >
      <div className="reel">
        <div className="reel-track" ref={track}>
          {clips.length > 1 &&
            [-1, 1].map((step) => {
              const adjacent =
                clips[(index + step + clips.length) % clips.length];
              return (
                <div
                  key={step}
                  className="reel-neighbor"
                  style={{ transform: "translateY(" + step * 100 + "%)" }}
                  aria-hidden="true"
                >
                  <img src={adjacent.poster} alt="" draggable={false} />
                  <div className="reel-details">
                    <div>
                      <strong>{adjacent.title}</strong>
                      <span>
                        <Glyph id={adjacent.author} size={22} />
                        {people[adjacent.author].name} · 어제 {adjacent.time}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          <button
            ref={trigger}
            className="reel-toggle"
            aria-label={playLabel}
            {...gestures}
            onClick={(e) => {
              if (!e.detail || !skipClick.current) pause(!paused);
            }}
          >
            <video
              key={clip.id}
              ref={video}
              src={clip.src}
              poster={clip.poster}
              loop
              playsInline
              muted={muted}
              preload="metadata"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDuration(v.duration);
                if (elapsed) v.currentTime = elapsed;
              }}
              onError={() => fail(true)}
              onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
            />
            {error ? (
              <span>영상을 불러오지 못했어요.</span>
            ) : (
              <span className="play-mark" data-paused={paused}>
                {paused ? (
                  <Play size={24} fill="currentColor" />
                ) : (
                  <Pause size={24} fill="currentColor" />
                )}
              </span>
            )}
          </button>
          <div className="reel-details">
            <div aria-live="polite" aria-atomic="true">
              <strong>{clip.title}</strong>
              <span>
                <Glyph id={clip.author} size={22} />
                {people[clip.author].name} · 어제 {clip.time}
              </span>
            </div>
            <button
              aria-label="좋아요"
              aria-pressed={favorite}
              onClick={() =>
                like(
                  favorite
                    ? liked.filter((id) => id !== clip.id)
                    : [...liked, clip.id],
                )
              }
            >
              <Heart size={24} fill={favorite ? "currentColor" : "none"} />
              {clip.likes + Number(favorite)}
            </button>
          </div>
        </div>
        <div className="reel-tools">
          <span className="reel-count">
            {index + 1} / {clips.length}
          </span>
          <button
            title={soundLabel}
            aria-label={soundLabel}
            onClick={() => mute(!muted)}
          >
            {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          {!expanded && (
            <button
              aria-label="하이라이트 크게 보기"
              title="크게 보기"
              onClick={expand}
            >
              <Maximize2 size={17} />
            </button>
          )}
        </div>
        <input
          className="reel-progress"
          aria-label="재생 위치"
          type="range"
          disabled={!duration}
          min={0}
          max={duration || 1}
          step="0.01"
          value={elapsed}
          aria-valuetext={stamp(elapsed) + " / " + stamp(duration)}
          style={{
            backgroundSize:
              (duration ? (100 * elapsed) / duration : 0) + "% 3px, 100% 3px",
          }}
          onChange={(e) => {
            const t = e.currentTarget.valueAsNumber;
            if (video.current) video.current.currentTime = t;
            seek(t);
          }}
        />
      </div>
      <div className="reel-footer">
        <button
          className="reel-room"
          title={clip.room.name + (server ? " 멤버 보기" : " 서버 입장")}
          aria-label={clip.room.name + (server ? " 멤버 보기" : " 서버로 이동")}
          onClick={() => enter(clip.room)}
        >
          <Glyph server id={clip.room.art} size={30} />
          <b>{clip.room.name}</b>
          <ChevronRight size={16} />
        </button>
        <button
          className="reel-step"
          aria-label="이전 하이라이트"
          title="이전 하이라이트"
          onClick={() => move(-1)}
          disabled={clips.length < 2}
        >
          <ChevronUp size={19} />
        </button>
        <button
          className="reel-step"
          aria-label="다음 하이라이트"
          title="다음 하이라이트"
          onClick={() => move(1)}
          disabled={clips.length < 2}
        >
          <ChevronDown size={19} />
        </button>
      </div>
    </section>
  );
  return expanded ? (
    <Modal title="AI 하이라이트" onClose={close} initialFocus={trigger}>
      {feed}
    </Modal>
  ) : (
    feed
  );
}
