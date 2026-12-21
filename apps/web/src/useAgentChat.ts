import { useState, useRef, useEffect } from "react";
import {
  localReply,
  modelContext,
  modelMessages,
  type Turn,
  type Quote,
} from "../../../packages/core/assistant";
import {
  askModel,
  failureMessage,
  getProvider,
  type Provider,
} from "./aiModel";

export function useAgentChat(open: boolean) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<{ question: string; quote?: Quote }>();
  const [partial, setPartial] = useState("");
  const [provider, setProvider] = useState<Provider | "offline" | "checking">(
    "checking",
  );
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  const lastGame = turns
    .slice()
    .reverse()
    .find((t) => t.answer.gameId)?.answer.gameId;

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

  useEffect(() => () => request.current?.abort(), []);
  function stop() {
    request.current?.abort("stopped");
  }
  async function ask(
    question: string,
    context: Parameters<typeof localReply>[1],
    shortcut = false,
  ) {
    if (!question.trim() || pending || request.current) return false;
    const cited = context.quote;
    const local = localReply(question, context);
    const model = modelContext(question, context, local, shortcut);
    setError("");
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
        if (mode !== "demo") {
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
        }
      } catch (err) {
        if (controller.signal.reason !== "stopped")
          setError(
            failureMessage(
              controller.signal.reason === "timeout"
                ? new Error("timeout")
                : err,
            ),
          );
        return false;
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
    return true;
  }

  return { turns, pending, partial, provider, error, lastGame, ask, stop };
}
