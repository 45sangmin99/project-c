import { useState, useEffect, useLayoutEffect, useRef } from "react";
import {
  ChartNoAxesColumn,
  ChevronRight,
  ChevronLeft,
  Sparkles,
} from "lucide-react";
import {
  activity,
  rooms,
  people,
  presence,
  normalize,
  matchTags,
  recommendations,
  games,
  type Room,
} from "../../../packages/core/catalog";
import {
  availability,
  defaultPlan,
  requestPlan,
} from "../../../packages/core/plan";
import {
  Brand,
  Prompt,
  Modal,
  Steam,
  image,
  Glyph,
  useStored,
  arcPosition,
} from "./shared";
import { Appointment } from "./Plan";
import { Specs, CompareLink, type Team } from "./Specs";

import { Chat, useChatTabs } from "./Chat";
import { Assistant, useAssistant } from "./Assistant";
import { Voice } from "./Voice";
type Props = { room: Room; enter: (room: Room) => void };
type Popup =
  | { kind: "spec"; team: Team }
  | { kind: "game" }
  | { kind: "history"; id?: number }
  | { kind: "activity"; item: (typeof activity)[number] };

const views = [
  { id: "activity", label: "다른 서버 활동" },
  { id: "members", label: "멤버 목록" },
] as const;

function ServerLists({
  room,
  show,
}: {
  room: Room;
  show: (popup: Popup) => void;
}) {
  const [view, select] = useState<(typeof views)[number]["id"]>("activity");
  const panel = useRef<HTMLDivElement>(null);
  const offsets = useRef({ activity: 0, members: 0 });
  const members = [0, ...room.members];

  useLayoutEffect(() => {
    const list = panel.current!;
    const desktop = window.matchMedia("(min-width: 901px)");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    list.scrollTop = offsets.current[view];
    // Keep the arc stationary while rows scroll through it.
    let rowHeight = 0;
    let frame = 0;
    let destination = 0;
    function positionRows() {
      const top = list.scrollTop;
      offsets.current[view] = top;
      if (desktop.matches && rowHeight)
        list.style.setProperty("--scroll-rows", String(top / rowHeight));
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    function measure() {
      stop();
      rowHeight = list.firstElementChild?.getBoundingClientRect().height ?? 0;
      positionRows();
    }
    function wheel(event: WheelEvent) {
      if (
        !desktop.matches ||
        !rowHeight ||
        event.ctrlKey ||
        event.shiftKey ||
        !event.deltaY ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
      )
        return;

      // Leave fine-grained pixel input to the browser, without snapping it back.
      const { deltaMode, deltaY } = event;
      if (deltaMode === WheelEvent.DOM_DELTA_PIXEL && Math.abs(deltaY) < 64) {
        stop();
        return;
      }
      const end = list.scrollHeight - list.clientHeight;
      if (end <= 0) return;
      event.preventDefault();
      const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 3 : 100;
      const steps =
        deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? 4
          : Math.max(1, Math.round(Math.abs(deltaY) / unit));
      // Count rapid wheel ticks from the pending row, not the animation's midpoint.
      const start = list.scrollTop;
      const row = Math.round((frame ? destination : start) / rowHeight);
      const next = Math.max(
        0,
        Math.min(end, (row + Math.sign(deltaY) * steps) * rowHeight),
      );
      if (frame && next === destination) return;
      stop();
      destination = next;
      const began = performance.now();
      function move(now: number) {
        const t = Math.min(1, Math.max(0, now - began) / 200);
        list.scrollTop = start + (next - start) * (1 - (1 - t) ** 3);
        positionRows();
        frame = t < 1 ? requestAnimationFrame(move) : 0;
      }
      if (reduceMotion.matches) list.scrollTop = next;
      else if (next !== start) frame = requestAnimationFrame(move);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    const events = new AbortController();
    const { signal } = events;
    list.addEventListener("scroll", positionRows, { passive: true, signal });
    list.addEventListener("wheel", wheel, { passive: false, signal });
    list.addEventListener("pointerdown", stop, { signal });
    list.addEventListener("keydown", stop, { signal });
    return () => {
      stop();
      events.abort();
      observer.disconnect();
    };
  }, [view]);

  return (
    <>
      <div className="rail-tabs" role="tablist" aria-label="서버 목록 전환">
        {views.map(({ id, label }, i) => (
          <button
            key={id}
            id={"rail-" + id}
            role="tab"
            aria-label={label}
            aria-controls="rail-panel"
            aria-selected={view === id}
            tabIndex={view === id ? 0 : -1}
            onClick={() => select(id)}
            onKeyDown={(event) => {
              let next;
              if (event.key === "Home") next = 0;
              else if (event.key === "End") next = views.length - 1;
              else if (event.key === "ArrowLeft" || event.key === "ArrowRight")
                next = 1 - i;
              else return;
              event.preventDefault();
              select(views[next].id);
              document.getElementById("rail-" + views[next].id)?.focus();
            }}
          >
            {id === "activity" && <ChevronLeft size={16} />}
            <span>{label}</span>
            {id === "activity" ? (
              <i className="online" />
            ) : (
              <span className="member-count">{members.length}</span>
            )}
            {id === "members" && <ChevronRight size={16} />}
          </button>
        ))}
      </div>
      <div
        key={view}
        id="rail-panel"
        className="arc"
        ref={panel}
        role="tabpanel"
        aria-labelledby={"rail-" + view}
        tabIndex={0}
      >
        {view === "activity"
          ? activity
              .filter((a) => rooms[a.room] !== room)
              .map((a, i, items) => (
                <button
                  key={a.room}
                  style={arcPosition(i, Math.min(items.length, 4))}
                  onClick={() => show({ kind: "activity", item: a })}
                >
                  <span>
                    {people[a.uid].name} · {a.game}
                    <small>{rooms[a.room].name}</small>
                  </span>
                  <Glyph server id={rooms[a.room].art} size={44} />
                </button>
              ))
          : members.map((id, i) => (
              <button
                key={id}
                style={arcPosition(i, Math.min(members.length, 4))}
                onClick={() => show({ kind: "history", id })}
              >
                <span>
                  {people[id].name}
                  {id === 0 && <span className="me">나</span>}
                  <small>{presence(id)}</small>
                </span>
                <Glyph id={id} size={44} />
              </button>
            ))}
      </div>
    </>
  );
}

export function Lounge({ room, enter }: Props) {
  const [plan, update] = useStored("plan." + room.id, defaultPlan);
  const tabs = useChatTabs();
  const ai = useAssistant();
  const [drawer, setDrawer] = useState(false);
  const [planning, showPlan] = useState(false),
    [popup, show] = useState<Popup | null>(null);
  const [filter, search] = useState(""),
    [index, setIndex] = useState(0);
  const center = useRef<HTMLDivElement>(null);
  // The recommendation group includes the requester even when listening outside voice.
  const ids = [0, ...room.voice];
  const list = recommendations(ids, filter),
    game = list[index] ?? list[0];
  const order = ids
    .slice()
    .sort((a, b) => matchTags(game, b).length - matchTags(game, a).length);
  const fits = order.filter((id) => matchTags(game, id).length);
  const best = people[fits[0]];

  const { start, reminder } = availability(ids, plan.from);
  const booked = games.find((g) => g.id === plan.gameId) ?? games[0];
  const close = () => show(null);
  const compare = (team: Team) => show({ kind: "spec", team });
  const prev = () => setIndex((n) => (n + list.length - 1) % list.length);
  const next = () => setIndex((n) => (n + 1) % list.length);
  function toPlan(value: boolean) {
    showPlan(value);
    setDrawer(true);
    requestAnimationFrame(() =>
      center.current?.closest("dialog")?.scrollTo({ top: 0 }),
    );
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (popup) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !drawer) {
        e.preventDefault();
        ai.launch();
        return;
      }
      if (
        !drawer &&
        ai.open &&
        e.key === "Escape" &&
        !ai.compact &&
        !e.isComposing &&
        (e.target === document.body ||
          (e.target instanceof Element &&
            e.target.closest("#nook-ai, .ai-launch")))
      ) {
        ai.close();
        return;
      }
      if (!drawer || planning || e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [list.length, popup, planning, drawer, ai.open, ai.compact]);
  function query(raw: string) {
    const q = normalize(raw);
    const change = requestPlan(q, plan);
    if (typeof change === "string") return <p>{change}</p>;
    if (change) {
      update(change);
      toPlan(true);
      return;
    }
    if (/사양/.test(q)) {
      compare({
        game: planning ? booked : game,
        ids,
      });
      return;
    }
    if (/기록/.test(q)) {
      show({ kind: "history" });
      return;
    }
    const term = /전체|모든|초기화|다시|^추천해줘$|^협동|^게임추천/.test(q)
      ? ""
      : q;
    if (!recommendations(ids, term).length)
      return (
        <p>추천 목록에 없어요. 등반, 생존, 요리 같은 단어로 찾아보세요.</p>
      );
    search(term);
    setIndex(0);
    toPlan(false);
  }
  function record(id: number) {
    const p = people[id],
      shared = matchTags(game, id);
    return (
      <div className="record" key={id}>
        <Glyph id={id} size={41} />
        <span>
          {p.name} · {p.game}
          <small>
            {shared.length
              ? "겹치는 취향 · " + shared.join(" · ")
              : p.tags.join(" · ")}
          </small>
        </span>
        <b>{p.hours}시간</b>
      </div>
    );
  }

  return (
    <div className={ai.open && !ai.compact ? "lounge ai-open" : "lounge"}>
      <header>
        <a className="return" href="#/" aria-label="내 아지트로 돌아가기">
          <ChevronLeft size={19} />
          <Glyph server id={room.art} size={33} />
          <span>{room.name}</span>
        </a>
        <Brand />
      </header>
      <main>
        <Voice room={room} history={(id) => show({ kind: "history", id })} />
        <Chat room={room} tabs={tabs} ask={ai.launch} />
        <Assistant
          ai={ai}
          tabs={tabs}
          ids={ids}
          plan={plan}
          openSchedule={() => toPlan(true)}
          browseGames={() => toPlan(false)}
          openGame={(id) => {
            search("");
            setIndex(
              Math.max(
                0,
                recommendations(ids).findIndex((g) => g.id === id),
              ),
            );
            toPlan(false);
          }}
        />
        <aside className="rail others">
          <button
            className="ai-launch"
            ref={ai.launcher}
            title="AI 채팅 (Ctrl / ⌘ + K)"
            aria-label="AI 채팅"
            aria-keyshortcuts="Control+k Meta+k"
            aria-expanded={ai.open}
            onClick={() => ai.launch()}
          >
            <Sparkles size={16} fill="currentColor" /> AI 채팅
            <kbd>Ctrl K</kbd>
          </button>
          <ServerLists room={room} show={show} />
        </aside>
      </main>
      {drawer && (
        <Modal
          title={planning ? "게임 일정" : "게임 추천"}
          side
          onClose={() => setDrawer(false)}
        >
          <div ref={center} className="middle">
            {planning ? (
              <Appointment
                room={room}
                plan={plan}
                update={update}
                back={() => toPlan(false)}
                game={game}
                compare={compare}
              />
            ) : (
              <section className="center" aria-label="Steam 게임 추천">
                <div className="intro">
                  <Sparkles size={21} fill="currentColor" />
                  <h1>
                    {ids.length === 1
                      ? "나를 위한 추천"
                      : "함께할 " + ids.length + "명을 위한 추천"}
                  </h1>
                </div>
                <div className="slider">
                  <button
                    className="circle"
                    aria-label="이전 추천"
                    disabled={list.length === 1}
                    onClick={prev}
                  >
                    <ChevronLeft size={21} />
                  </button>
                  <button
                    id="cover"
                    aria-label="게임 상세 보기"
                    onClick={() => show({ kind: "game" })}
                  >
                    <img key={game.id} alt={game.name} src={image(game.id)} />
                  </button>
                  <button
                    className="circle"
                    aria-label="다음 추천"
                    disabled={list.length === 1}
                    onClick={next}
                  >
                    <ChevronRight size={21} />
                  </button>
                </div>
                <div id="dots">
                  {list.map((g, i) => (
                    <button
                      aria-current={i === index}
                      aria-label={g.name + " 보기"}
                      key={g.id}
                      onClick={() => setIndex(i)}
                    />
                  ))}
                  {filter && (
                    <button
                      className="remove-filter"
                      onClick={() => {
                        search("");
                        setIndex(0);
                      }}
                    >
                      전체 보기
                    </button>
                  )}
                </div>
                <div aria-live="polite">
                  <h2 id="game">{game.name}</h2>
                  <div className="game-meta">
                    <span id="tags">
                      {ids.length > 1 ? ids.length + "인 협동 · " : ""}
                      {game.tags.slice(0, 2).join(" · ")}
                    </span>
                    <CompareLink
                      game={game}
                      ids={ids}
                      onClick={() => compare({ game, ids })}
                    />
                  </div>
                  <p id="reason">
                    {best ? (
                      <>
                        {best.id === 0
                          ? "내가"
                          : best.name + (best.id === 1 ? "가" : " 님이")}{" "}
                        {best.hours}시간 즐긴 <strong>{best.game}</strong>처럼{" "}
                        {game.hook}
                      </>
                    ) : (
                      "다 같이 새로운 장르에 도전해 봐요."
                    )}
                    <br />
                    {game.pitch}
                  </p>
                </div>
                <div className="actions">
                  <Steam id={game.id} />
                  <button
                    className="secondary"
                    onClick={() => show({ kind: "history" })}
                  >
                    <ChartNoAxesColumn size={18} />
                    플레이 기록
                  </button>
                </div>
                <button id="brief" onClick={() => toPlan(true)}>
                  <span className="bot-symbol">
                    <Sparkles size={18} />
                  </span>
                  <span>
                    <strong>서버 AI</strong> · 오늘 {start}:00에 {booked.name}
                    <small>
                      {ids.length}명 일정 조율 ·{" "}
                      {ids.length > 1 || plan.notify
                        ? reminder +
                          " 알림 " +
                          (plan.sent ? "미리 보기" : "예약")
                        : "알림 신청하기"}
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              </section>
            )}
          </div>

          <Prompt
            submit={query}
            hints={[
              "다 같이 언제 게임할 수 있어?",
              "나도 10분 전에 불러줘",
              "등반 게임 추천해 줘",
              "같이 생존하는 게임",
              "가벼운 파티 게임",
              "전체 추천 보기",
            ]}
            placeholder={
              planning
                ? "내 AI에게 “나도 10분 전에 불러줘”"
                : "게임을 추천받거나 일정을 물어보세요"
            }
          />
        </Modal>
      )}
      {popup?.kind === "spec" && <Specs {...popup.team} close={close} />}
      {popup?.kind === "history" && (
        <Modal
          title={
            popup.id === undefined
              ? "함께 본 플레이 기록"
              : people[popup.id].name + "의 플레이 기록"
          }
          onClose={close}
        >
          <p>최근 2주 동안 가장 오래 한 게임이에요.</p>
          {(popup.id === undefined ? ids : [popup.id]).map(record)}
          <p>
            {ids.length}명 중 {fits.length}명의 취향이 {game.name}의 특징과
            겹쳐요.
          </p>
        </Modal>
      )}
      {popup?.kind === "game" && (
        <Modal title={game.name} onClose={close}>
          <img className="banner" alt="" src={image(game.id)} />
          <p>{game.tags.join(" · ")}</p>
          <p>{game.pitch}</p>
          {fits.map(record)}
        </Modal>
      )}
      {popup?.kind === "activity" && (
        <Modal title={rooms[popup.item.room].name} onClose={close}>
          <div className="record">
            <Glyph id={popup.item.uid} size={46} />
            <span>
              {people[popup.item.uid].name}
              <small>{popup.item.game} 플레이 중</small>
            </span>
            <Glyph server id={rooms[popup.item.room].art} />
          </div>
          <button
            className="primary fill"
            onClick={() => enter(rooms[popup.item.room])}
          >
            서버 입장
          </button>
        </Modal>
      )}
    </div>
  );
}
