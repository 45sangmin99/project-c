import { Bell, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import {
  games,
  people,
  type Room,
  type Game,
} from "../../../packages/core/catalog";
import {
  availability,
  defaultPlan,
  type Plan,
} from "../../../packages/core/plan";
import { Glyph, image } from "./shared";
import { CompareLink, type Team } from "./Specs";

export function Appointment({
  room,
  game,
  plan,
  update,
  back,
  compare,
}: {
  room: Room;
  game: Game;
  plan: Plan;
  update: (p: Plan) => void;
  back: () => void;
  compare: (team: Team) => void;
}) {
  const ids = [0, ...room.voice],
    booked = games.find((g) => g.id === plan.gameId) ?? games[0];
  const { slots, start, end, reminder } = availability(ids, plan.from);
  const guests = ids.filter((id) =>
    id === 0 ? plan.notify : id === ids.at(-1),
  );
  return (
    <section className="center" id="schedule" aria-label="게임 일정">
      <div className="plan-top">
        <button id="back" onClick={back}>
          <ChevronLeft size={16} />
          게임 추천
        </button>
        <span>알림 시연 · {plan.sent ? reminder : "18:30"}</span>
      </div>
      <div className="planner">
        <div className="host">
          <Sparkles size={19} />
          서버 AI <span>{room.name}</span>
        </div>
        <div className="booking">
          <img alt="" src={image(booked.id)} />
          <div>
            <h1>
              오늘 {start}:00 – {start + 1}:00
            </h1>
            <span>
              {booked.name} · {ids.length}명 · 게임 라운지
            </span>
            <CompareLink
              game={booked}
              ids={ids}
              onClick={() => compare({ game: booked, ids })}
            />
          </div>
        </div>
        <p>
          {ids.length === 1
            ? "내가 설정한 시간에 맞췄어요."
            : start +
              ":00부터 " +
              end +
              ":00까지 모두 비어 있어요. 함께할 수 있는 첫 한 시간을 잡았어요."}
        </p>
        {game !== booked && !plan.sent && (
          <button onClick={() => update({ ...plan, gameId: game.id })}>
            추천받은 {game.name} 게임으로 변경
          </button>
        )}
        <div id="availability">
          <div className="slot-head">
            <b>개인 AI 응답</b>
            <span>함께할 시간</span>
          </div>
          <div className="schedule-grid">
            <div className="ticks">
              {[19, 20, 21, 22, 23, 24].map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
            {slots.map(({ id, from, to }) => (
              <div className="slot" key={id}>
                <div className="agent">
                  <Glyph id={id} size={24} />
                  {people[id].name} AI
                </div>
                <div
                  className="hours"
                  title={from + ":00 – " + to + ":00"}
                  role="img"
                  aria-label={
                    people[id].name + " " + from + "시부터 " + to + "시까지"
                  }
                  style={
                    {
                      "--start": (from - 19) * 20 + "%",
                      "--length": (to - from) * 20 + "%",
                      "--choice": (start - 19) * 20 + "%",
                    } as React.CSSProperties
                  }
                />
              </div>
            ))}
          </div>
          {!plan.sent && (
            <button
              onClick={() =>
                update({ ...plan, from: plan.from === 20 ? 22 : 20 })
              }
            >
              나는 {plan.from === 20 ? 22 : 20}시부터 가능해
              <ChevronRight size={14} />
            </button>
          )}
        </div>
        <div id="reminders">
          {plan.sent ? (
            <>
              <div className="slot-head">
                <Bell size={16} />
                {reminder} · 알림 미리 보기
              </div>
              {guests.map((id) => (
                <div className="message" key={id}>
                  <Glyph id={id} size={30} />
                  <div>
                    <b>{people[id].name}의 AI</b>
                    <p>
                      10분 뒤에 {booked.name} 시작해요. 게임 라운지에서 만나요!
                    </p>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              <div className="message">
                <Bell size={18} />
                <div>
                  <b>시작 10분 전 알림</b>
                  <p>
                    {guests.map((id) => people[id].name).join(" · ") ||
                      "알림을 신청해 보세요."}
                  </p>
                </div>
                <span>{reminder}</span>
              </div>
              <button
                aria-pressed={plan.notify}
                onClick={() => update({ ...plan, notify: !plan.notify })}
              >
                {plan.notify ? "내 알림 예약 취소" : "나도 10분 전에 불러줘"}
              </button>
            </>
          )}
        </div>
      </div>
      <div id="plan-actions">
        {plan.sent ? (
          <button onClick={() => update(defaultPlan)}>
            처음부터 다시 보기
          </button>
        ) : (
          <button
            disabled={!guests.length}
            onClick={() => update({ ...plan, sent: true })}
          >
            <Bell size={17} />
            {reminder} 알림 미리 보기
            <ChevronRight size={15} />
          </button>
        )}
      </div>
    </section>
  );
}
