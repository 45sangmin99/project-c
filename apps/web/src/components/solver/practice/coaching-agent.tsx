'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Bot, LoaderCircle, RefreshCw } from 'lucide-react';
import type { WrittenQuestion as CoachingQuestion } from '@project-c/contracts';
type CoachingAnswer = { reply: string };
import { describe } from './api';
import { CoachingMarkdown } from './coaching-markdown';

interface AgentProps {
  readonly repeated: boolean;
  readonly testQuestion?: string;
  readonly unavailable?: string;
  readonly ask: (
    question: CoachingQuestion,
    signal: AbortSignal,
  ) => Promise<CoachingAnswer>;
}
interface Turn {
  readonly input: CoachingQuestion;
  readonly answer?: CoachingAnswer;
  readonly error?: string;
}
export function CoachingAgent({
  repeated,
  ask,
  unavailable,
  testQuestion = '어떤 테스트를 더 해볼까요?',
}: AgentProps) {
  const questions = [
    {
      question: repeated
        ? '지난번과 비교해 어떤 점이 달라졌나요?'
        : '제 설명에서 빠진 부분이 있나요?',
    },
    { question: testQuestion },
    { question: '제가 이 방식을 고른 이유가 잘 드러나나요?' },
  ];
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const latest = turns.at(-1);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!scroller.current || !last.current) return;
    // 긴 답변은 마지막 줄 대신 질문과 인용문부터 읽을 수 있게 한다.
    scroller.current.scrollTop = last.current.offsetTop - 14;
  }, [turns]);
  async function send(retry = false, prompt?: CoachingQuestion) {
    if (unavailable || pending.current) return;
    const question = prompt?.question ?? draft.trim();
    if (!retry && !question) return;
    const input = retry
      ? latest?.input
      : {
          question,
          previous: latest?.answer
            ? { question: latest.input.question, reply: latest.answer.reply }
            : undefined,
        };
    if (!input) return;
    const before = retry ? turns.slice(0, -1) : turns;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);

    setTurns([...before, { input }]);
    if (!retry && !prompt) setDraft('');
    try {
      const answer = await ask(
        input,
        AbortSignal.any([controller.signal, AbortSignal.timeout(52000)]),
      );

      if (!controller.signal.aborted) setTurns([...before, { input, answer }]);
    } catch (error) {
      if (!controller.signal.aborted)
        setTurns([...before, { input, error: describe(error) }]);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <aside
      aria-label="RAON Agent"
      className="flex min-w-0 flex-col overflow-hidden rounded-panel border border-line bg-surface text-[0.9375rem] leading-[1.6] text-body shadow-[0_3px_12px_#17335205]"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-line px-5 py-4">
        <span className="grid size-9 place-items-center rounded-[12px] bg-blue text-on-fill">
          <Bot size={22} aria-hidden />
        </span>
        <h2 className="text-[1.125rem] font-bold tracking-tight text-ink">
          RAON Agent
        </h2>
        <div className="ml-auto flex items-center gap-1.5 text-[0.8125rem] font-medium text-muted">
          <span
            className={
              unavailable
                ? 'size-2 rounded-full bg-muted'
                : 'size-2 rounded-full bg-green'
            }
          />
          {unavailable ? '연결 대기' : busy ? '분석 중' : '질문 가능'}
        </div>
      </header>
      <div
        ref={scroller}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 [overflow-wrap:anywhere]"
      >
        {!latest && (
          <div className="grid gap-2">
            <h3 className="mb-2 font-semibold text-ink">
              이번 풀이에서 궁금한 점이 있나요?
            </h3>
            {questions.map((q) => (
              <button
                type="button"
                key={q.question}
                disabled={!!unavailable || busy}
                className="rounded-control border border-line px-3 py-3 text-left text-sm hover:bg-blue-selected hover:text-blue-hover"
                onClick={() => void send(false, q)}
              >
                {q.question}
              </button>
            ))}
          </div>
        )}
        <div role="log" aria-label="역량별 질문과 답변" aria-live="polite">
          {turns.map(({ input, answer, error }, i) => (
            <div
              key={i}
              ref={i === turns.length - 1 ? last : undefined}
              className="mb-5"
            >
              <p className="ml-auto w-fit max-w-[92%] rounded-[16px] rounded-br-[4px] bg-blue px-4 py-2.5 whitespace-pre-wrap text-on-fill">
                {input.question}
              </p>
              {answer ? (
                <div className="mt-2 text-body">
                  <CoachingMarkdown text={answer.reply} />
                </div>
              ) : error ? (
                <div className="mt-2" role="alert">
                  <p>{error}</p>
                  {i === turns.length - 1 && (
                    <button
                      type="button"
                      className="mt-2 inline-flex items-center gap-1.5 font-semibold text-blue-hover"
                      disabled={!!unavailable || busy}
                      onClick={() => void send(true)}
                    >
                      <RefreshCw size={14} />
                      다시 시도
                    </button>
                  )}
                </div>
              ) : (
                <p className="mt-3 flex items-center gap-2 text-muted">
                  <LoaderCircle
                    size={16}
                    className="motion-safe:animate-spin"
                  />
                  풀이 기록을 확인하고 있어요.
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="shrink-0 px-4 pb-4 pt-2"
      >
        {unavailable && (
          <p className="mb-2 text-[0.85rem] text-muted" role="status">
            {unavailable}
          </p>
        )}
        <div className="flex items-end gap-1 rounded-[14px] border border-control-border bg-surface p-2.5 focus-within:border-blue focus-within:ring-2 focus-within:ring-blue-border">
          <textarea
            value={draft}
            aria-label="Agent에게 질문"
            rows={2}
            maxLength={600}
            disabled={busy}
            className="min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-0.5 font-sans text-[0.9375rem] leading-[1.55] text-ink outline-none placeholder:text-muted"
            placeholder="풀이에 대해 질문하세요"
            onChange={(e) => {
              setDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="submit"
            aria-label="질문 보내기"
            disabled={!!unavailable || busy || !draft.trim()}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-blue text-on-fill hover:bg-blue-hover disabled:bg-blue-bg disabled:text-blue"
          >
            <ArrowUp size={20} aria-hidden />
          </button>
        </div>
      </form>
    </aside>
  );
}
