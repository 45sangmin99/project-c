import { useState } from "react";
import {
  CalendarCheck,
  Check,
  ChevronDown,
  Clock3,
  Headphones,
  LoaderCircle,
  MonitorPlay,
  PhoneOff,
  Radio,
  Sparkles,
  Volume2,
} from "lucide-react";
import {
  meetingAttendees,
  meetingChannel,
  meetingNotes,
  meetingSpeaker,
  presenter,
  meetingSummary,
  myAction,
  nextAgenda,
  timeRange,
  type MeetingIntent,
} from "../../../packages/core/meeting";
import { people } from "../../../packages/core/catalog";
import { Glyph } from "./shared";
import { Odin } from "./Odin";
import { useMeeting } from "./MeetingSession";
import type { VoiceState } from "./Voice";
import "./meeting.css";

export function MeetingBar({
  voice,
  launch,
  share,
}: {
  voice: VoiceState;
  launch: () => void;
  share: () => void;
}) {
  const { coordination, appointment } = useMeeting();
  const channel = voice.all.find((item) => item.id === meetingChannel.id);
  if (!channel)
    return (
      <div className="meeting-bar ended">
        <CalendarCheck size={22} />
        <div>
          <b>{meetingChannel.name} 종료 · 30분</b>
          <span>
            {appointment ? (
              <>
                다음 회의 · <time>{appointment}</time>
              </>
            ) : coordination?.phase === "unavailable" ? (
              "공통 시간이 없어요"
            ) : (
              "다음 회의 일정을 조율하고 있어요"
            )}
          </span>
        </div>
        <button onClick={launch}>
          <Sparkles size={15} /> 회의 기록
        </button>
      </div>
    );
  const { here, ids } = channel;
  return (
    <section
      className="meeting-bar"
      aria-label={meetingChannel.name + " 음성 채팅"}
    >
      <div className="meeting-top">
        <span className="meeting-broadcast">
          <Radio size={19} />
        </span>
        <b>{channel.name}</b>
        <span className="meeting-duration">30분째 진행 중</span>
        <button
          className="open-screen"
          onClick={share}
          aria-label="화면 공유"
          title={presenter.name + "의 화면 공유 보기"}
        >
          <MonitorPlay size={15} />
          <span className="presenter-name">{presenter.name}의</span> 화면 공유
        </button>
        {here && (
          <button
            className="meeting-leave"
            title="회의 음성 나가기"
            aria-label="회의 음성 나가기"
            onClick={() => voice.join(null)}
          >
            <PhoneOff size={16} />
          </button>
        )}
      </div>
      <div className="meeting-audience">
        <div className="meeting-faces" aria-label="음성 참여자">
          {ids.map((id) => (
            <span
              key={id}
              title={meetingSpeaker(id)}
              aria-label={meetingSpeaker(id)}
            >
              <Glyph id={id} size={24} />
            </span>
          ))}
        </div>
        <Odin compact />
        <span className="meeting-connected">
          {here ? <Headphones size={13} /> : <Volume2 size={13} />}
          {here ? "연결됨" : "참여 중"} · {ids.length}명
        </span>
        <span className="meeting-speaking">
          <span className="meeting-wave" aria-hidden>
            <i />
            <i />
            <i />
            <i />
          </span>
          {meetingSpeaker(8)} 발언 중
        </span>
        {here ? (
          <button onClick={launch}>
            <Sparkles size={14} /> AI에게 묻기
          </button>
        ) : (
          <button onClick={() => voice.join(channel.id)}>
            <Volume2 size={14} /> 음성 참여
          </button>
        )}
      </div>
    </section>
  );
}

export function MeetingCatchup() {
  const { coordination, appointment } = useMeeting();
  // Keep the original greeting in the live chat, even when a new meeting is booked.
  const [record] = useState(!!coordination);
  return (
    <article
      className="ai-turn meeting-catchup"
      aria-label="RAON이 미리 준비한 회의 요약"
    >
      <header>
        <span>
          <Sparkles size={15} fill="currentColor" />
        </span>
        <b>RAON</b>
        <small>{meetingChannel.name} · 30분</small>
      </header>
      <div className="ai-response">
        <div>
          <p className="meeting-greeting">
            {record
              ? "지난 제주 여행 회의에서 정한 내용이에요."
              : `${people[0].name}님, 늦으셔서 제가 먼저 요약해 놨어요.`}
          </p>
          <ol>
            {meetingSummary.map(({ range, text }) => (
              <li key={range}>
                <time>{range}</time>
                <span>{text}</span>
              </li>
            ))}
          </ol>
          <div className="meeting-action">
            {record && appointment ? (
              <>
                <b>
                  다음 {meetingChannel.name} · <time>{appointment}</time>
                </b>
                <span>{nextAgenda}</span>
              </>
            ) : (
              <>
                <b>친구들이 나를 부른 이유</b>
                <span>{myAction}</span>
              </>
            )}
          </div>
          <MeetingEvidence kind="summary" />
        </div>
      </div>
    </article>
  );
}

export function MeetingEvidence({ kind }: { kind: MeetingIntent }) {
  const notes =
    kind === "reason"
      ? meetingNotes.slice(0, 4)
      : kind === "arrival"
        ? meetingNotes.slice(-2)
        : meetingNotes;
  return (
    <details className="meeting-notes">
      <summary>
        <Clock3 size={14} /> {kind === "reason" ? "근거" : "회의"} 발언{" "}
        {notes.length}개 보기 <ChevronDown size={15} />
      </summary>
      {notes.map((note) => (
        <div key={note.at}>
          <b>
            {note.at} · {meetingSpeaker(note.author)}
          </b>
          <span>{note.text}</span>
        </div>
      ))}
    </details>
  );
}

export function MeetingSchedule() {
  const { coordination, appointment } = useMeeting();
  if (!coordination) return null;
  const { phase, replies, date } = coordination;
  const complete = phase === "booked";
  const collecting = phase === "collecting";
  return (
    <div className="meeting-schedule">
      <header>
        <Sparkles size={16} />
        <b>서버 에이전트</b>
        <span>
          {replies.length}/{meetingAttendees.length}명 응답
        </span>
      </header>
      <div className="meeting-request">
        개인 에이전트 요청 · <time>{date}</time>
      </div>
      <progress
        value={replies.length}
        max={meetingAttendees.length}
        aria-label="개인 에이전트 응답 수"
      />
      <ol>
        {meetingAttendees.map((id) => {
          const reply = replies.find((s) => s.id === id);
          return (
            <li key={id} data-ready={!!reply}>
              <Glyph id={id} size={20} />
              <span>{meetingSpeaker(id)}</span>
              <time>
                {reply
                  ? timeRange(reply)
                  : collecting
                    ? "확인 중"
                    : "응답 없음"}
              </time>
              {reply ? (
                <Check size={14} />
              ) : (
                collecting && (
                  <LoaderCircle className="meeting-spin" size={14} />
                )
              )}
            </li>
          );
        })}
      </ol>
      <footer role="status" data-booked={complete}>
        {complete ? <CalendarCheck size={19} /> : <Clock3 size={17} />}
        <div>
          <b>
            {complete
              ? "다음 " + meetingChannel.name + " 확정"
              : collecting
                ? "개인 에이전트 응답을 기다리고 있어요"
                : phase === "comparing"
                  ? "모두 겹치는 30분을 찾고 있어요"
                  : "모두 가능한 30분이 없어요"}
          </b>
          {complete && (
            <>
              <strong>{appointment}</strong>
              <span>
                {meetingAttendees.length}명 전원 가능 · {meetingChannel.name}{" "}
                채널
              </span>
              <span>안건 · {nextAgenda}</span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
