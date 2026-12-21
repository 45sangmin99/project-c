import { useEffect, useLayoutEffect, useState, useRef } from "react";
import {
  CalendarClock,
  ChevronRight,
  Gamepad2,
  LockKeyhole,
  MessageSquareText,
  Sparkles,
  X,
  CornerDownLeft,
} from "lucide-react";
import { Composer } from "./Composer";
import { games } from "../../../packages/core/catalog";
import { meetingChannel } from "../../../packages/core/meeting";
import type { Quote, Reply } from "../../../packages/core/assistant";
import type { Plan } from "../../../packages/core/plan";
import type { ChatTabs } from "./Chat";
import { image, useChatLayout } from "./shared";
import { useAgentChat } from "./useAgentChat";
import { useSocialPanel } from "./SocialPanel";
import { useMeeting } from "./MeetingSession";
import { MeetingCatchup, MeetingEvidence, MeetingSchedule } from "./Meeting";

const narrow = window.matchMedia("(max-width: 900px)");

const singleColumn = window.matchMedia("(max-width: 699px)");
export function useAssistant(initialTab: "ai" | "clips" | "people") {
  const [compact, setCompact] = useState(narrow.matches);
  const [single, setSingle] = useState(singleColumn.matches);
  const [hasBrief] = useState(initialTab === "ai");
  const panel = useSocialPanel(initialTab, single && !hasBrief);
  const open = !panel.folded && panel.tab === "ai";
  const selectTab = panel.open;
  const [quote, setQuote] = useState<Quote>();
  const field = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLElement | null>(null);
  useEffect(() => {
    function resize() {
      setCompact(narrow.matches);
      setSingle(singleColumn.matches);
    }
    narrow.addEventListener("change", resize);
    singleColumn.addEventListener("change", resize);
    return () => {
      narrow.removeEventListener("change", resize);
      singleColumn.removeEventListener("change", resize);
    };
  }, []);
  function launch(message?: Quote) {
    if (!open && document.activeElement instanceof HTMLElement) {
      launcher.current = document.activeElement;
    }
    if (message) setQuote(message);
    selectTab("ai");
    requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
  }
  function close() {
    panel.fold(true);
    requestAnimationFrame(() =>
      launcher.current?.focus({ preventScroll: true }),
    );
  }
  return {
    open,
    compact,
    single,
    launch,
    close,
    panel,
    hasBrief,
    hide: () => {
      if (single) panel.fold(true);
    },
    quote,
    setQuote,
    field,
  };
}

type Props = {
  ai: ReturnType<typeof useAssistant>;
  tabs: ChatTabs;
  ids: number[];
  plan: Plan;
  openGame: (id: number) => void;
  openSchedule: () => void;
  browseGames: () => void;
  meeting: boolean;
  showChat: () => void;
};

function Answer({
  answer,
  showChat,
  openGame,
  openSchedule,
  tabs,
  ai,
}: Pick<Props, "ai" | "tabs" | "openGame" | "openSchedule" | "showChat"> & {
  answer: Reply;
}) {
  const game = games.find((g) => g.id === answer.gameId);
  const nextDraft = [tabs.draft, answer.text].filter(Boolean).join("\n");
  function insert() {
    tabs.write(nextDraft);
    ai.hide();
    showChat();
    requestAnimationFrame(() => {
      const field = tabs.field.current;
      field?.focus();
      field?.setSelectionRange(nextDraft.length, nextDraft.length);
    });
  }
  return (
    <div className="ai-response">
      <Sparkles size={16} fill="currentColor" />
      <div>
        <p>{answer.text}</p>
        {answer.meeting === "schedule" ? (
          <MeetingSchedule />
        ) : (
          answer.meeting && <MeetingEvidence kind={answer.meeting} />
        )}
        {answer.truncated && (
          <small>
            답변이 길어 여기까지 표시했어요. 이어서 요청할 수 있어요.
          </small>
        )}
        {game && (
          <button className="ai-result" onClick={() => openGame(game.id)}>
            <img alt="" src={image(game.id)} />
            <b>{game.name}</b>
            <ChevronRight size={15} />
          </button>
        )}
        {answer.schedule && (
          <button className="ai-result" onClick={openSchedule}>
            <CalendarClock size={17} />
            <b>일정 보기</b>
            <ChevronRight size={15} />
          </button>
        )}
        <button
          type="button"
          className="ai-insert"
          hidden={answer.meeting === "schedule"}
          onClick={insert}
          disabled={nextDraft.length > 2000}
          title={
            nextDraft.length > 2000
              ? "입력 가능한 2,000자를 넘어요"
              : "전송 전에 채팅창에서 수정할 수 있어요"
          }
        >
          <CornerDownLeft size={13} />
          {tabs.name}
          {tabs.direct === null ? "에" : " 대화에"} 넣기
        </button>
      </div>
    </div>
  );
}

export function Assistant({
  ai,
  tabs,
  ids,
  plan,
  openGame,
  openSchedule,
  browseGames,
  meeting,
  showChat,
}: Props) {
  const { field, quote, setQuote, open } = ai;
  const prepared = meeting && ai.hasBrief;
  const [draft, write] = useState("");
  const { turns, pending, partial, provider, error, lastGame, ask, stop } =
    useAgentChat(open);
  const { coordination, schedule } = useMeeting();
  const requested = turns.at(-1)?.answer.meeting === "schedule";
  useEffect(() => {
    if (requested) schedule();
  }, [requested, schedule]);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const channel = tabs.name;
  const suggestions = [
    {
      Icon: MessageSquareText,
      name: "대화 요약",
      label: channel + " 요약해 줘",
    },
    {
      Icon: Gamepad2,
      name: "게임 추천",
      label: lastGame ? "다른 게임 추천해 줘" : "같이 할 게임 추천해 줘",
    },
    { Icon: CalendarClock, name: "일정", label: "다들 몇 시에 가능해?" },
  ];
  const empty = !turns.length && !pending && !quote;
  useLayoutEffect(() => {
    const el = log.current;
    if (!el || !open) return;
    if (prepared && !turns.length && !pending) el.scrollTop = 0;
    else if (follow.current) el.scrollTop = el.scrollHeight;
  }, [
    turns,
    pending,
    partial,
    open,
    prepared,
    error,
    quote,
    coordination?.phase,
  ]);
  useChatLayout(
    log,
    field,
    draft,
    !open
      ? "closed"
      : prepared && !turns.length && !pending
        ? "intro"
        : "column",
  );

  async function send(
    raw: string,
    source: "input" | "shortcut" | "reply" = "input",
  ) {
    const question = raw.trim();
    if (!question || pending) return;
    const cited = source === "shortcut" ? undefined : quote;
    const context = {
      ids,
      plan,
      recent: tabs.recent.current,
      channel,
      meeting,
      quote: cited,
      lastGame,
    };
    follow.current = true;
    if (source === "input") write("");
    if (cited) setQuote(undefined);
    field.current?.focus();
    if (!(await ask(question, context, source === "shortcut"))) {
      if (source === "input") write(question);
      if (cited) setQuote((current) => current ?? cited);
    }
  }
  return (
    <section
      id="nook-ai"
      hidden={!open}
      inert={!open}
      className="agent-panel"
      data-meeting={meeting}
      aria-label="RAON AI 채팅"
    >
      {!meeting && (
        <div className="ai-top">
          <span className="ai-title">RAON</span>
          <nav className="ai-tools" aria-label="AI 도구">
            <button
              title="게임 추천"
              aria-label="게임 추천"
              className="games-launch"
              aria-haspopup="dialog"
              onClick={browseGames}
            >
              <Gamepad2 size={16} />
              게임 추천
            </button>
            <button
              aria-label="게임 일정"
              title="게임 일정"
              aria-haspopup="dialog"
              onClick={openSchedule}
            >
              <CalendarClock size={15} />
              일정
            </button>
          </nav>
        </div>
      )}
      <div
        className="ai-log"
        ref={log}
        role="log"
        aria-label="AI 대화 기록"
        aria-busy={!!pending}
        onScroll={(event) => {
          const el = event.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 32;
        }}
      >
        {prepared && <MeetingCatchup />}
        {empty && !prepared && (
          <div className="ai-welcome">
            <div className="ai-mark">
              <Sparkles size={32} strokeWidth={1.6} fill="currentColor" />
            </div>
            <h2>{meeting ? meetingChannel.name : "무엇을 도와드릴까요?"}</h2>
            <p>
              {meeting
                ? "제주 여행에 대해 궁금한 점을 직접 입력해 주세요."
                : "채팅 속 메시지 옆 별을 누르면 인용해서 물어볼 수 있어요."}
            </p>
            {!meeting && (
              <div className="ai-suggestions">
                {suggestions.map(({ Icon, name, label }) => (
                  <button key={name} onClick={() => send(label, "shortcut")}>
                    <Icon size={17} />
                    {label}
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {turns.map((turn, i) => (
          <div className="ai-turn" key={i}>
            <div className="ai-question">
              {turn.quote && (
                <blockquote>
                  {turn.quote.name} · {turn.quote.text}
                </blockquote>
              )}
              {turn.question}
            </div>
            <Answer
              answer={turn.answer}
              showChat={showChat}
              ai={ai}
              tabs={tabs}
              openGame={openGame}
              openSchedule={openSchedule}
            />
          </div>
        ))}
        {pending && (
          <div className="ai-turn">
            <div className="ai-question">
              {pending.quote && (
                <blockquote>
                  {pending.quote.name} · {pending.quote.text}
                </blockquote>
              )}
              {pending.question}
            </div>
            <div className="ai-response">
              <Sparkles size={16} />
              <p>{partial || "답변을 쓰고 있어요…"}</p>
            </div>
          </div>
        )}
      </div>
      <div className="ai-bottom">
        {error && <p role="alert">{error}</p>}
        {quote ? (
          <div className="ai-quote">
            <div>
              <b>{quote.name}</b>
              <span>{quote.text}</span>
            </div>
            <button aria-label="인용 취소" onClick={() => setQuote(undefined)}>
              <X size={16} />
            </button>
            <button
              className="reply-hint"
              disabled={!!pending}
              onClick={() => send("답장 추천해 줘", "reply")}
            >
              답장 추천
            </button>
          </div>
        ) : (
          !meeting &&
          !empty && (
            <div className="ai-shortcuts">
              {suggestions.map(({ Icon, name, label }) => (
                <button
                  key={name}
                  title={label}
                  disabled={!!pending}
                  onClick={() => send(label, "shortcut")}
                >
                  <Icon size={13} />
                  {name}
                </button>
              ))}
            </div>
          )
        )}
        <Composer
          field={field}
          value={draft}
          write={write}
          placeholder={
            quote
              ? "이 메시지에 대해 묻기"
              : meeting
                ? "여행 회의에 대해 물어보세요"
                : "RAON에게 질문하기"
          }
          label="AI 메시지"
          submitLabel="AI에게 보내기"
          submit={() => send(draft)}
          stop={pending ? stop : undefined}
          tools={
            !meeting && (
              <>
                <button type="button" onClick={browseGames}>
                  <Gamepad2 size={18} /> 게임 추천
                </button>
                <button type="button" onClick={openSchedule}>
                  <CalendarClock size={18} /> 게임 일정
                </button>
                <button
                  type="button"
                  disabled={!!pending}
                  onClick={() => send(suggestions[0].label, "shortcut")}
                >
                  <MessageSquareText size={18} /> 대화 요약
                </button>
              </>
            )
          }
        />
        <div className="ai-hint">
          <span
            className="ai-private"
            title="채널 요약은 이 기기에서 처리해요. AI 질문과 인용한 메시지는 모델에 전달돼요."
          >
            <LockKeyhole size={12} />
            {
              {
                raon: "Raon 1 mini",
                gateway: "AI",
                demo: "데모",
                checking: "확인 중",
                offline: "연결 확인 필요",
              }[provider]
            }
            {meeting && (empty || turns.at(-1)?.answer.meeting) && !pending
              ? " · 회의록과 일정은 예시예요"
              : " · 개인 대화"}
          </span>
          {!meeting && (
            <span>
              <kbd>Ctrl</kbd> + <kbd>K</kbd> 바로 입력
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
