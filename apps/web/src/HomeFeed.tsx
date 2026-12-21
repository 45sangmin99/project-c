import {
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  people,
  presence,
  rooms as catalogRooms,
  voiceTopics,
  type Room,
} from "../../../packages/core/catalog";
import { Glyph } from "./shared";
import { meetingRoom, meetingChannel } from "../../../packages/core/meeting";
import { RoomScene, type Scene } from "./RoomScene";

function preview(server: number, detail: string, scene?: Scene) {
  const room = catalogRooms[server];
  const name =
    room === meetingRoom ? meetingChannel.name : voiceTopics[room.id][0];
  return { server, name, detail, scene };
}
export const previews = [
  preview(0, "2판째 진행 중", "moba"),
  preview(6, "30분째", "trip"),
  preview(9, "40분째", "fps"),
  preview(1, "1시간째"),
  preview(2, "2시간째", "craft"),
  preview(11, "10분째"),
  preview(10, "한 자리 남음", "fps"),
];
export function Face({ id, status = false }: { id: number; status?: boolean }) {
  return (
    <span className="home-face" aria-hidden="true">
      <Glyph id={id} size={30} />
      {status && <i data-status={presence(id)} />}
    </span>
  );
}

type RoomStripProps = {
  ref: Ref<(direction: number) => void>;
  rooms: Room[];
  enter: (room: Room) => void;
  members: (room: Room) => void;
  more: () => void;
};
export function RoomStrip({
  ref,
  rooms,
  enter,
  members,
  more,
}: RoomStripProps) {
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ first: true, last: false });
  function move(direction: number) {
    const list = strip.current;
    if (!list) return;
    const [first, second] = list.children;
    const step =
      second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    list.scrollBy({ left: direction * step });
  }
  useImperativeHandle(ref, () => move, []);
  useLayoutEffect(() => {
    const list = strip.current!;
    function update() {
      const first = list.scrollLeft < 1,
        last = list.scrollWidth - list.clientWidth - list.scrollLeft < 1;
      setEdges((old) =>
        old.first === first && old.last === last ? old : { first, last },
      );
    }
    function key(e: KeyboardEvent) {
      if (
        !list.clientWidth ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        e.isComposing ||
        (e.key !== "ArrowLeft" && e.key !== "ArrowRight") ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof Element &&
          e.target.closest("input, textarea, [contenteditable], [role=tab]"))
      )
        return;
      e.preventDefault();
      move(e.key === "ArrowLeft" ? -1 : 1);
    }
    // Let horizontal trackpads and touch gestures use native scroll snapping.
    let lastStep = -Infinity;
    let distance = 0;
    function wheel(event: WheelEvent) {
      const dy = event.deltaY;
      if (
        event.ctrlKey ||
        event.shiftKey ||
        Math.abs(dy) <= Math.abs(event.deltaX)
      )
        return;
      const atEnd =
        dy > 0
          ? list.scrollWidth - list.clientWidth - list.scrollLeft < 1
          : list.scrollLeft < 1;
      if (atEnd) return;
      event.preventDefault();
      if (event.timeStamp - lastStep < 100) return;
      distance =
        (dy * distance < 0 ? 0 : distance) + dy * (event.deltaMode ? 24 : 1);
      if (Math.abs(distance) < 32) return;
      move(Math.sign(distance));
      distance = 0;
      lastStep = event.timeStamp;
    }
    const observer = new ResizeObserver(update);
    observer.observe(list);
    list.addEventListener("scroll", update);
    list.addEventListener("wheel", wheel, { passive: false });
    document.addEventListener("keydown", key);
    update();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", update);
      list.removeEventListener("wheel", wheel);
      document.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <section className="open-rooms" aria-label="활동 중인 서버">
      <div className="home-heading">
        <h2>
          활동 중인 서버 <span>{previews.length}</span>
        </h2>
        <button
          className="home-arrow"
          aria-label="이전 서버"
          disabled={edges.first}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={19} />
        </button>
        <button
          className="home-arrow"
          aria-label="다음 서버"
          disabled={edges.last}
          onClick={() => move(1)}
        >
          <ChevronRight size={19} />
        </button>
        <button
          className="home-more"
          aria-label="활동 중인 서버 더보기"
          onClick={more}
        >
          더보기
        </button>
      </div>
      <div className="room-strip" ref={strip}>
        {previews.map(({ server, name, detail, scene }) => {
          const room = rooms[server];
          const ids = room.voice.length ? room.voice : room.members.slice(0, 1);
          return (
            <article className="room-preview" key={room.id}>
              <button
                className="room-link"
                onClick={() => enter(room)}
                aria-label={name + " · " + room.name + " 서버 입장"}
                title={room.name + " 서버 입장"}
              >
                <span className="room-screen">
                  {scene ? (
                    <>
                      <RoomScene scene={scene} />
                      <span className="room-owner">
                        {scene === "trip"
                          ? "제주 2박 3일"
                          : people[ids[0]].name + "의 화면"}
                      </span>
                    </>
                  ) : (
                    ids.map((id) => <Face key={id} id={id} />)
                  )}
                </span>
                <b>{room.name}</b>
                <small>
                  {room.id === meetingRoom.id && !room.voice.length
                    ? "회의 종료 · 기록 보기"
                    : name + " · " + detail}
                </small>
              </button>
              <button
                className="room-faces"
                aria-label={room.name + " 서버 멤버 보기"}
                title={room.name + " 멤버 보기"}
                onClick={() => members(room)}
              >
                {scene ? (
                  ids.slice(0, 3).map((id) => <Face key={id} id={id} />)
                ) : (
                  <span>멤버 보기</span>
                )}
              </button>
            </article>
          );
        })}
      </div>
      <div className="room-examples">
        <button onClick={() => move(edges.last ? -1 : 1)}>
          “{edges.last ? "이전" : "다음"} 서버 보여줘”
        </button>
        <button onClick={more}>“활동 중인 서버 보여줘”</button>
        <button onClick={() => enter(rooms[0])}>“내전 방 들어가줘”</button>
      </div>
    </section>
  );
}
