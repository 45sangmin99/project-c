import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Hash,
  Check,
  CheckCheck,
  FileText,
  Files,
  MapPin,
  MessageSquare,
  MousePointer2,
  Plane,
  Users,
} from "lucide-react";
import {
  tripFields,
  type TripKey,
  type TripSnapshot,
  type Peer,
} from "../../../packages/core/board";
import { meetingAttendees } from "../../../packages/core/meeting";
import { people } from "../../../packages/core/catalog";
import { useEditors, type TripBoard } from "./useTripBoard";
import { TextCursor, TripField } from "./TripField";
import "./tripWorkspace.css";

const colors = ["#7855ca", "#ce512b", "#1979a9", "#008264", "#bb487c"];
const color = (slot: number) => colors[slot % colors.length];
const name = (slot: number) =>
  people[meetingAttendees[slot]]?.name ?? "Guest " + (slot + 1);
const date = new Intl.DateTimeFormat("ko-KR", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const examples: Peer[] = [
  { slot: 3, cursor: { key: "arrival", x: 0.77, y: 0.36 } },
  { slot: 4, cursor: { key: "island", x: 0.65, y: 0.48 } },
];

function Pointer({ peer, example }: { peer: Peer; example: boolean }) {
  const cursor = peer.cursor;
  if (!cursor || "caret" in cursor) return null;
  return (
    <span
      className={"trip-pointer" + (example ? " example" : "")}
      data-slot={peer.slot}
      aria-hidden="true"
      style={
        {
          "--pointer-color": color(peer.slot),
          "--pointer-x": Math.min(cursor.x * 100, 99) + "%",
          "--pointer-y": cursor.y * 100 + "%",
        } as CSSProperties
      }
      data-left={cursor.x > 0.72}
    >
      <MousePointer2 size={19} fill="currentColor" stroke="white" />
      <b>{name(peer.slot)}</b>
    </span>
  );
}

export function TripPaper({
  board,
  entry,
}: {
  board: TripBoard;
  entry?: TripSnapshot;
}) {
  const editable = !entry;
  const { self, peers, move } = useEditors(editable ? board.socket : null);
  // Only the solo demo shows sample pointers. Real peers replace them on join.
  const demo = editable && self === 0 && peers.length === 1;
  const writers = demo
    ? examples
    : peers.filter((peer) => peer.slot !== self && peer.cursor);
  function pointer(e: MouseEvent<HTMLElement>, key: TripKey) {
    const bounds = e.currentTarget.getBoundingClientRect();
    move({
      key,
      x: Math.min(1, Math.max(0, (e.clientX - bounds.left) / bounds.width)),
      y: Math.min(1, Math.max(0, (e.clientY - bounds.top) / bounds.height)),
    });
  }
  return (
    <article className="trip-paper" data-editable={editable}>
      <div className="trip-topline">
        <span className="trip-place">
          <Plane size={15} />
          제주 · 2박 3일
        </span>
        {entry ? (
          <span className="trip-stamp">
            <CheckCheck size={14} /> 저장됨 · {date.format(entry.createdAt)}
          </span>
        ) : (
          <span
            className="trip-author"
            title="이 문서에서 쓸 커서 이름은 접속 순서에 따라 정해져요."
            style={{ "--writer": color(self) } as CSSProperties}
          >
            <i />내 커서 {name(self)} <span>·</span>{" "}
            {peers.length > 1 ? peers.length + "명 편집 중" : "공동 편집"}
          </span>
        )}
      </div>
      {tripFields.map(({ key, label }, index) => {
        const title = key === "title";
        if (entry && !entry.values[key].trim()) return null;
        return (
          <section
            key={key}
            className="trip-section"
            data-field={key}
            onMouseMove={editable ? (e) => pointer(e, key) : undefined}
          >
            {!title && (
              <h3>
                {index <= 3 ? (
                  <>
                    <span className="trip-day">DAY {index}</span>
                    {label}
                  </>
                ) : (
                  <>
                    {key === "todo" ? (
                      <Check size={16} />
                    ) : (
                      <FileText size={15} />
                    )}
                    {label}
                  </>
                )}
              </h3>
            )}
            {entry ? (
              title ? (
                <h2>{entry.values[key]}</h2>
              ) : (
                <p>{entry.values[key]}</p>
              )
            ) : (
              <div className="trip-writing">
                <TripField
                  doc={board.doc}
                  name={key}
                  label={label}
                  point={(caret) => move({ key, caret }, true)}
                />
                {writers.map(
                  ({ slot, cursor }) =>
                    cursor?.key === key &&
                    "caret" in cursor && (
                      <TextCursor
                        key={slot}
                        text={board.doc.getText(key)}
                        caret={cursor.caret}
                        author={name(slot)}
                        color={color(slot)}
                      />
                    ),
                )}
              </div>
            )}
            {writers.map(
              (peer) =>
                peer.cursor?.key === key && (
                  <Pointer key={peer.slot} peer={peer} example={demo} />
                ),
            )}
            {title && (
              <div className="trip-route">
                <MapPin size={14} />
                제주공항 <i /> 함덕 <i /> 우도
                <span>
                  <Users size={13} /> {meetingAttendees.length}명
                </span>
              </div>
            )}
          </section>
        );
      })}
      {demo && (
        <small className="trip-demo">
          Lily와 Ben의 커서는 시연용이에요. 다른 편집자가 들어오면 실제 위치가
          표시돼요.
        </small>
      )}
    </article>
  );
}

type DocumentProps = {
  board: TripBoard;
  entry?: TripSnapshot;
  open: (version?: number) => void;
  chat: () => void;
};

export function DocumentTabs({
  board,
  entry,
  open,
  chat,
  channel,
  reading,
}: DocumentProps & { channel: string; reading: boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState("");
  function scroll(direction: number) {
    const row = strip.current!;
    row.scrollBy({
      left: direction * row.clientWidth * 0.8,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  const items = [
    { id: "chat", label: channel, Icon: Hash, activate: chat, detail: "" },
    {
      id: "library",
      label: "문서",
      Icon: Files,
      activate: () => open(),
      detail: board.documents.length > 0 ? String(board.documents.length) : "",
    },
    ...board.documents.map((doc) => ({
      id: "doc-" + doc.version,
      label: doc.values.title,
      Icon: FileText,
      activate: () => open(doc.version),
      detail: "v" + doc.version,
    })),
  ];
  const selected = !reading
    ? "chat"
    : entry
      ? "doc-" + entry.version
      : "library";
  useLayoutEffect(() => {
    const tabs = strip.current!;
    const updateEdges = () => {
      const start = tabs.firstElementChild!.getBoundingClientRect().left;
      const end = tabs.lastElementChild!.getBoundingClientRect().right;
      const fits = end - start < tabs.parentElement!.clientWidth + 1;
      const first = tabs.scrollLeft < 1;
      const last = tabs.scrollWidth - tabs.clientWidth - tabs.scrollLeft < 1;
      setEdges(fits ? "" : first ? "start" : last ? "end" : "both");
    };
    const reveal = () => {
      const button = tabs.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!button || !tabs.clientWidth) return;
      const edge = tabs.getBoundingClientRect();
      const target = button.getBoundingClientRect();
      if (target.left < edge.left)
        tabs.scrollLeft += target.left - edge.left - 6;
      else if (target.right > edge.right)
        tabs.scrollLeft += target.right - edge.right + 6;
      updateEdges();
    };
    reveal();
    if (
      selected !== "chat" &&
      tabs.clientWidth &&
      document.activeElement === document.body
    )
      tabs
        .querySelector<HTMLElement>('[aria-selected="true"]')
        ?.focus({ preventScroll: true });
    const resize = new ResizeObserver(reveal);
    resize.observe(tabs);
    tabs.addEventListener("scroll", updateEdges);
    return () => {
      resize.disconnect();
      tabs.removeEventListener("scroll", updateEdges);
    };
  }, [selected, board.documents.length, channel]);
  return (
    <div className="document-nav" data-edges={edges || undefined}>
      {edges && (
        <button
          className="tab-step"
          title="이전 탭 보기"
          aria-label="이전 탭 보기"
          disabled={edges === "start"}
          onClick={() => scroll(-1)}
        >
          <ChevronLeft size={17} />
        </button>
      )}
      <div
        ref={strip}
        className="document-tabs"
        role="tablist"
        aria-label="채팅과 문서"
        onWheel={(event) => {
          const row = event.currentTarget;
          if (event.deltaX || row.scrollWidth <= row.clientWidth) return;
          row.scrollLeft += event.deltaY;
        }}
      >
        {items.map(({ id, label, Icon, activate, detail }, i) => (
          <button
            key={id}
            type="button"
            role="tab"
            data-tab={id}
            aria-selected={selected === id}
            aria-controls={
              id === "chat"
                ? "chat-panel"
                : reading
                  ? "document-panel"
                  : undefined
            }
            title={detail ? label + " · " + detail : label}
            tabIndex={selected === id ? 0 : -1}
            onClick={activate}
            onKeyDown={(event) => {
              const count = items.length;
              let next;
              if (event.key === "ArrowRight") next = (i + 1) % count;
              else if (event.key === "ArrowLeft")
                next = (i + count - 1) % count;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = count - 1;
              else return;
              event.preventDefault();
              items[next].activate();
              strip.current
                ?.querySelectorAll("button")
                [next]?.focus({ preventScroll: true });
            }}
          >
            <Icon size={16} />
            <span>{label}</span>
            {detail && <small>{detail}</small>}
          </button>
        ))}
      </div>
      {edges && (
        <button
          className="tab-step"
          title="다음 탭 보기"
          aria-label="다음 탭 보기"
          disabled={edges === "end"}
          onClick={() => scroll(1)}
        >
          <ChevronRight size={17} />
        </button>
      )}
    </div>
  );
}

export function TripDocuments({ board, entry, open, chat }: DocumentProps) {
  return (
    <section
      className="trip-canvas trip-reader"
      role="tabpanel"
      id="document-panel"
      aria-label={entry ? entry.values.title : "저장한 문서"}
      tabIndex={0}
    >
      {entry ? (
        <TripPaper board={board} entry={entry} />
      ) : (
        <div className="trip-archive">
          <h2>
            <Files size={20} /> 저장한 문서
          </h2>
          {!board.documents.length ? (
            <div className="trip-empty">
              <FileText size={35} />
              <b>
                {!board.socket
                  ? "공유 문서에 연결 중"
                  : "아직 저장된 문서가 없어요"}
              </b>
              <p>
                {board.failure ||
                  (board.socket &&
                    "공유 화면에서 ‘문서화’를 누르면 상단에 문서 탭이 생겨요.")}
              </p>
            </div>
          ) : (
            <div className="trip-list">
              {board.documents.map((doc) => (
                <button
                  key={doc.version}
                  onClick={() => open(doc.version)}
                  title={doc.values.title}
                >
                  <FileText size={18} />
                  <b>{doc.values.title}</b>
                  <span>v{doc.version}</span>
                  <time dateTime={new Date(doc.createdAt).toISOString()}>
                    {date.format(doc.createdAt)}
                  </time>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <button className="trip-chat-return" onClick={chat}>
        <MessageSquare size={15} />
        채팅으로 돌아가기
      </button>
    </section>
  );
}
