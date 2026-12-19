import { useEffect, useLayoutEffect, useState, useRef } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Gamepad2,
  LockKeyhole,
  MessageSquareText,
  PanelRightClose,
  Sparkles,
  X,
  CornerDownLeft,
  Square,
} from "lucide-react";
import { games } from "../../../packages/core/catalog";
import {
  localReply,
  modelContext,
  modelMessages,
  type Quote,
  type Turn,
  type Reply,
} from "../../../packages/core/assistant";
import type { Plan } from "../../../packages/core/plan";
import type { ChatTabs } from "./Chat";
import { image, useChatLayout } from "./shared";
import {
  askModel,
  failureMessage,
  getProvider,
  type Provider,
} from "./aiModel";

const narrow = window.matchMedia("(max-width: 900px)");

export function useAssistant() {
  const [compact, setCompact] = useState(narrow.matches);
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState<Quote>();
  const field = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function resize() {
      setCompact(narrow.matches);
    }
    narrow.addEventListener("change", resize);
    return () => narrow.removeEventListener("change", resize);
  }, []);
  function launch(message?: Quote) {
    if (message) setQuote(message);
    setOpen(true);
    requestAnimationFrame(() => field.current?.focus());
  }
  function close() {
    setOpen(false);
    requestAnimationFrame(() =>
      launcher.current?.focus({ preventScroll: true }),
    );
  }
  return { open, compact, launch, close, quote, setQuote, field, launcher };
}

type Props = {
  ai: ReturnType<typeof useAssistant>;
  tabs: ChatTabs;
  ids: number[];
  plan: Plan;
  openGame: (id: number) => void;
  openSchedule: () => void;
  browseGames: () => void;
};

function Answer({
  answer,
  openGame,
  openSchedule,
  tabs,
  ai,
}: Pick<Props, "ai" | "tabs" | "openGame" | "openSchedule"> & {
  answer: Reply;
}) {
  const game = games.find((g) => g.id === answer.gameId);
  const nextDraft = [tabs.draft, answer.text].filter(Boolean).join("\n");
  function insert() {
    tabs.write(nextDraft);
    if (ai.compact) ai.close();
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
          onClick={insert}
          disabled={nextDraft.length > 2000}
          title={
            nextDraft.length > 2000
              ? "입력 가능한 2,000자를 넘어요"
              : "전송 전에 채팅창에서 수정할 수 있어요"
          }
        >
          <CornerDownLeft size={13} />
          {tabs.channel.name}에 넣기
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
}: Props) {
  const { open, compact, field, quote, setQuote, close } = ai;
  const [draft, write] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<{ question: string; quote?: Quote }>();
  const [partial, setPartial] = useState("");
  const [provider, setProvider] = useState<Provider | "offline" | "checking">(
    "checking",
  );
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const channel = tabs.channel.name;
  const lastGame = turns
    .slice()
    .reverse()
    .find((t) => t.answer.gameId)?.answer.gameId;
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
  const empty = !turns.length && !pending;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    getProvider(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(setProvider)
      .catch(() => {
        if (!controller.signal.aborted) setProvider("offline");
      });
    return () => controller.abort();
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !compact) return;
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, [open, compact]);
  useLayoutEffect(() => {
    const el = log.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [turns, pending, partial, open, compact, error, quote]);
  useChatLayout(
    log,
    field,
    draft,
    !open ? "closed" : compact ? "sheet" : "column",
  );
  useEffect(() => () => request.current?.abort(), []);

  async function send(
    raw: string,
    source: "input" | "shortcut" | "reply" = "input",
  ) {
    const question = raw.trim();
    if (!question || pending || request.current) return;
    const cited = source === "shortcut" ? undefined : quote;
    const context = {
      ids,
      plan,
      recent: tabs.recent.current,
      channel,
      quote: cited,
      lastGame,
    };
    const local = localReply(question, context);
    const model = modelContext(question, context, local, source === "shortcut");
    follow.current = true;
    setError("");
    if (source === "input") write("");
    if (cited) setQuote(undefined);
    field.current?.focus();
    let answer = local;
    if (provider !== "demo" && model) {
      const controller = new AbortController();
      request.current = controller;
      const timeout = window.setTimeout(
        () => controller.abort("timeout"),
        50000,
      );
      setPartial("");
      setPending({ question, quote: cited });
      try {
        const mode =
          provider === "checking" || provider === "offline"
            ? await getProvider(controller.signal)
            : provider;
        setProvider(mode);
        if (mode === "demo") throw new Error("unconfigured");
        const result = await askModel(
          mode,
          modelMessages(question, cited, turns, model),
          controller.signal,
          setPartial,
        );
        controller.signal.throwIfAborted();
        answer = {
          ...result,
          gameId: model.gameId,
          schedule: model.schedule,
          fromModel: true,
        };
      } catch (err) {
        if (controller.signal.reason !== "stopped")
          setError(
            failureMessage(
              controller.signal.reason === "timeout"
                ? new Error("timeout")
                : err,
            ),
          );
        if (source === "input") write(question);
        if (cited) setQuote((current) => current ?? cited);
        return;
      } finally {
        clearTimeout(timeout);
        request.current = null;
        setPending(undefined);
        setPartial("");
      }
    }
    answer ??= {
      text: "지금은 데모 모드예요. 대화 요약, 게임 추천, 일정 확인을 도와드릴 수 있어요.",
    };
    setTurns((old) => [...old, { question, quote: cited, answer }]);
  }
  if (!open) return null;
  const panel = (
    <section id="nook-ai" aria-label="nook AI 채팅">
      <div className="ai-top">
        <span className="ai-title">nook AI</span>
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
        <button
          className="circle"
          onClick={close}
          aria-label="AI 채팅 닫기"
          title="AI 채팅 닫기 (Esc)"
        >
          {compact ? <X size={19} /> : <PanelRightClose size={18} />}
        </button>
      </div>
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
        {empty && (
          <div className="ai-welcome">
            <div className="ai-mark">
              <Sparkles size={34} strokeWidth={1.6} fill="currentColor" />
            </div>
            <h2>무엇을 도와드릴까요?</h2>
            <p>
              궁금한 메시지 옆 <Sparkles size={14} fill="currentColor" />을 눌러
              물어보세요.
            </p>
            <div className="ai-suggestions">
              {suggestions.map(({ Icon, name, label }) => (
                <button key={name} onClick={() => send(label, "shortcut")}>
                  <Icon size={17} />
                  {label}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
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
        <form
          className="ai-compose"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <textarea
            ref={field}
            rows={1}
            value={draft}
            maxLength={2000}
            aria-label="AI 메시지"
            placeholder={
              quote ? "이 메시지에 대해 묻기" : "nook AI에게 물어보세요"
            }
            readOnly={!!pending}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault();
                send(draft);
              }
            }}
          />
          {pending ? (
            <button
              key="stop"
              type="button"
              onClick={(event) => {
                event.preventDefault();
                request.current?.abort("stopped");
              }}
              aria-label="응답 중지"
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              key="send"
              type="submit"
              disabled={!draft.trim()}
              aria-label="AI에게 보내기"
            >
              <ArrowUp size={19} />
            </button>
          )}
        </form>
        <div className="ai-hint">
          <span
            className="ai-private"
            title="채널 요약은 이 기기에서 처리해요. AI 질문과 인용한 메시지는 모델에 전달돼요."
          >
            <LockKeyhole size={12} />
            개인 대화 ·{" "}
            {
              {
                raon: "Raon 1 mini",
                gateway: "AI",
                demo: "데모",
                checking: "확인 중",
                offline: "연결 확인 필요",
              }[provider]
            }
          </span>
          {!compact && (
            <span>
              <kbd>Ctrl</kbd> + <kbd>K</kbd> 바로 입력
            </span>
          )}
        </div>
      </div>
    </section>
  );
  return compact ? (
    <dialog
      className="ai-sheet"
      aria-label="개인 AI 채팅"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      {panel}
    </dialog>
  ) : (
    panel
  );
}
