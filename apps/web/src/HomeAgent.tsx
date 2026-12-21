import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Clapperboard,
  LayoutGrid,
  Plus,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { defaultPlan } from "../../../packages/core/plan";
import { Composer } from "./Composer";
import { useAgentChat } from "./useAgentChat";
import { useChatLayout } from "./shared";

type Props = {
  open: boolean;
  toggle: (open: boolean) => void;
  command: (input: string) => ReactNode;
  viewingProfile: boolean;
};
const actions = [
  { label: "온라인 친구", command: "온라인 친구 보여줘", Icon: Users },
  {
    label: "활동 중인 서버",
    command: "활동 중인 서버 보여줘",
    Icon: LayoutGrid,
  },
  { label: "AI 하이라이트", command: "하이라이트 보여줘", Icon: Clapperboard },
  { label: "서버 추가", command: "서버 추가", Icon: Plus },
];

export function HomeAgent({ open, toggle, command, viewingProfile }: Props) {
  const [draft, write] = useState("");
  const [result, show] = useState<ReactNode>();
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const { turns, pending, partial, provider, error, lastGame, ask, stop } =
    useAgentChat(true);
  const focus = () => field.current?.focus({ preventScroll: true });
  useChatLayout(log, field, draft, open ? "column" : "closed");
  useLayoutEffect(() => {
    const el = log.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [turns, pending, partial, open, error]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector("dialog[open]")
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        focus();
      } else if (e.key === "Escape") {
        if (result) show(null);
        else if (open) toggle(false);
      }
    }
    const dismiss = (e: PointerEvent) => {
      if (!popup.current?.contains(e.target as Node)) show(null);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open, result, toggle]);

  async function send() {
    const question = draft.trim();
    if (!question || pending) return;
    write("");
    const action = command(question);
    // A handled navigation command returns null. Only free text goes to RAON.
    if (action !== undefined) {
      show(action);
      return;
    }
    show(null);
    follow.current = true;
    toggle(true);
    focus();
    // Home has no active channel. Never attach DM or server messages to its requests.
    const sent = await ask(question, {
      ids: [0],
      recent: [],
      plan: defaultPlan,
      channel: "홈",
      lastGame,
    });
    if (!sent) write(question);
  }
  return (
    <>
      {open && (
        <section
          id="nook-ai"
          className="agent-main home-agent"
          aria-label="RAON AI 채팅"
        >
          <header className="ai-top">
            <button
              className="circle"
              title="홈으로 돌아가기"
              aria-label="AI 채팅 닫기"
              onClick={() => toggle(false)}
            >
              <ArrowLeft size={20} />
            </button>
            <h2 className="ai-title">RAON 에이전트</h2>
            <small>
              {
                {
                  raon: "Raon 1 mini",
                  gateway: "AI",
                  checking: "연결 확인 중",
                  demo: "데모",
                  offline: "연결 확인 필요",
                }[provider]
              }
            </small>
          </header>
          <div
            ref={log}
            className="ai-log"
            role="log"
            aria-label="AI 대화 기록"
            aria-busy={!!pending}
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 32;
            }}
          >
            {!turns.length && !pending && !error && (
              <div className="ai-welcome">
                <Sparkles size={30} />
                <h2>무엇을 도와드릴까요?</h2>
              </div>
            )}
            {turns.map(({ question, answer }, i) => (
              <div className="ai-turn" key={i}>
                <div className="ai-question">{question}</div>
                <div className="ai-response">
                  <Sparkles size={16} fill="currentColor" />
                  <div>
                    <p>{answer.text}</p>
                    {answer.truncated && (
                      <small>
                        답변이 길어 여기까지 표시했어요. 이어서 요청할 수
                        있어요.
                      </small>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {pending && (
              <div className="ai-turn">
                <div className="ai-question">{pending.question}</div>
                <div className="ai-response">
                  <Sparkles size={16} />
                  <p>{partial || "답변을 쓰고 있어요…"}</p>
                </div>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </section>
      )}
      <footer className="home-command">
        <div className="dock" ref={popup}>
          {result && (
            <section className="suggest" aria-label="요청 결과">
              <div className="between">
                <b>요청 결과</b>
                <button
                  className="circle"
                  aria-label="검색 결과 닫기"
                  onClick={() => show(null)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="results" onClick={() => show(null)}>
                {result}
              </div>
            </section>
          )}
          <Composer
            field={field}
            value={draft}
            write={(v) => {
              write(v);
              show(null);
            }}
            label="AI 메시지"
            submitLabel="AI에게 보내기"
            placeholder="RAON에게 물어보세요"
            submit={send}
            stop={pending ? stop : undefined}
            toolIcon={<Sparkles />}
            tools={
              <>
                <button
                  type="button"
                  onClick={() => {
                    toggle(!open);
                    focus();
                  }}
                >
                  {open ? <ArrowLeft size={18} /> : <Sparkles size={18} />}{" "}
                  {open ? "홈으로 돌아가기" : "RAON 대화 열기"}
                </button>
                {actions.map(({ label, command: input, Icon }) => (
                  <button
                    type="button"
                    key={input}
                    onClick={() => show(command(input))}
                  >
                    <Icon size={18} />
                    {label}
                  </button>
                ))}
              </>
            }
          />
        </div>
        <div className="home-keys">
          <span>
            <kbd>Ctrl</kbd>
            <kbd>K</kbd>바로 입력
          </span>
          <span>
            <kbd>Enter</kbd>전송
          </span>
          {open ? (
            <span>
              <kbd>Esc</kbd>닫기
            </span>
          ) : (
            !viewingProfile && (
              <span>
                <kbd>←</kbd>
                <kbd>→</kbd>서버 넘기기
              </span>
            )
          )}
          {!open && (turns.length > 0 || pending || error) && (
            <button
              onClick={() => {
                toggle(true);
                focus();
              }}
            >
              <Sparkles size={14} />
              RAON 대화 열기
            </button>
          )}
        </div>
      </footer>
    </>
  );
}
