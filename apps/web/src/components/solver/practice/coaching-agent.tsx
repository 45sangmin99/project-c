'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  ChevronDown,
  LoaderCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  asksForExample,
  ENROLLMENT_DESIGN,
  needsDesignExample,
  SKILL_GUIDES,
  SKILLS,
  type CoachingQuestion,
  type CoachingAnswer,
  type Skill,
} from '@project-c/contracts';
import type { SkillScores } from '../../report/skills';
import { describe } from './api';

interface AgentProps {
  readonly scores: SkillScores;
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
const HINTS: [Skill, RegExp][] = [
  ['이해도', /이해|역질문|구술/],
  ['리소스 활용', /리소스|자원|메모리|비용|도구활용|토큰|효율/],
  ['검증', /테스트|검사|예외처리|검토/],
  ['소통', /커뮤니케이션|담당자|의사소통/],
  ['결과물', /산출물|완성도|제출물/],
  ['설계', /구조|요구사항|설계/],
];

// 점수로 물을 때는 동점인 다른 역량을 임의로 고르지 않는다.
function topic(question: string, scores: SkillScores) {
  const text = question.replace(/\s/g, '');
  const primary = SKILLS.find((skill) =>
    text.includes(skill.replace(/\s/g, '')),
  );
  if (primary) return primary;
  const score = text.match(/(\d{1,3}(?:\.\d+)?)점/)?.[1];
  if (score) {
    const matches = SKILLS.filter((skill) => scores[skill] === Number(score));
    return matches.length === 1 ? matches[0] : undefined;
  }
  return HINTS.find(([, hint]) => hint.test(text))?.[0];
}

function Reply({ answer }: { readonly answer: CoachingAnswer }) {
  if (answer.state === 'example') {
    const useGuide = needsDesignExample(answer);
    const content = useGuide ? ENROLLMENT_DESIGN : answer;
    return (
      <div className="mt-2 grid gap-3.5 text-body">
        {useGuide && (
          <p className="text-[0.85rem] text-muted">
            강좌 정원이 고정된 문제라서 이 조건에 맞는 연습 예시를 보여드려요.
          </p>
        )}
        <p>{content.solution}</p>
        <div>
          <strong className="mb-1 block text-ink">좋은 평가를 받는 이유</strong>
          <p>{content.reason}</p>
        </div>
        <div className="rounded-control bg-blue-selected px-3.5 py-3">
          <strong className="mb-1 block text-blue-hover">
            {answer.skill === '이해도' ? '역질문 답변 예시' : '프롬프트 예시'}
          </strong>
          <p className="whitespace-pre-wrap">{content.suggestion}</p>
        </div>
        <div>
          <strong className="mb-1 block text-ink">직접 확인할 점</strong>
          <p>{content.check}</p>
        </div>
        <p className="text-[0.8rem] text-muted">
          {answer.scope === 'problem'
            ? '이번 문제에 맞춘 연습용 가상 예시예요.'
            : '역량별로 준비한 일반적인 연습 예시예요.'}
        </p>
      </div>
    );
  }
  if (answer.state === 'insufficient') {
    const guide = SKILL_GUIDES[answer.skill];
    return (
      <div className="mt-2 grid gap-2 text-body">
        <p>이번 기록만으로는 {answer.skill} 점수의 이유를 확인하기 어려워요.</p>
        <strong className="text-ink">일반적인 개선 예시</strong>
        <p>{guide.example}</p>
        <p>{guide.check}</p>
      </div>
    );
  }
  return (
    <div className="mt-2 grid gap-2 text-body">
      {answer.quote && (
        <blockquote className="rounded-r-control border-l-[3px] border-blue bg-blue-selected px-3 py-2 font-medium whitespace-pre-wrap text-blue-hover">
          &quot;{answer.quote}&quot;
        </blockquote>
      )}
      <p>{answer.reason}</p>
      <p>
        <strong className="mr-1.5 text-ink">바꿀 점</strong>
        {answer.action}
      </p>
      <div className="rounded-control bg-soft px-3.5 py-3">
        <strong className="mb-1 block text-ink">
          {answer.skill === '이해도'
            ? '역질문 답변 예시'
            : '이렇게 요청해 보세요'}
        </strong>
        <p>{answer.suggestion}</p>
      </div>
    </div>
  );
}

function exampleRequest(skill: Skill): string {
  return skill + '에 대한 고득점 풀이 예시를 알려줘';
}

function example(skill: Skill) {
  if (skill === '이해도')
    return '이해도 점수를 높이려면 역질문에 어떻게 답해야 할까요?';
  if (skill === '결과물')
    return '결과물에서 놓친 부분과 수정 방법을 알려 주세요.';
  return skill + ' 점수에 영향을 준 프롬프트와 고칠 점을 알려 주세요.';
}

export function CoachingAgent({ scores, ask, unavailable }: AgentProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState<Skill>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [picker, setPicker] = useState(false);
  const latest = turns.at(-1);
  const detected = topic(draft, scores);
  const skill = detected ?? selected;
  const choosing = !latest || picker;
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!scroller.current || !last.current) return;
    // 긴 답변은 마지막 줄 대신 질문과 인용문부터 읽을 수 있게 한다.
    scroller.current.scrollTop = last.current.offsetTop - 14;
  }, [turns]);
  function choose(value: Skill) {
    setSelected(value);
    if (SKILLS.some((name) => exampleRequest(name) === draft))
      setDraft(exampleRequest(value));
    else if (!draft.trim() || SKILLS.some((name) => example(name) === draft))
      setDraft(example(value));
    else if (detected && detected !== value) setDraft(example(value));
    setPicker(false);
    setNotice('');
    field.current?.focus();
  }
  function prepareExample() {
    if (!skill) return;
    setDraft(exampleRequest(skill));
    setNotice('');
    setPicker(false);
    field.current?.focus();
  }
  async function send(retry = false) {
    if (unavailable || pending.current) return;
    const question = draft.trim();
    if (!retry && !question) return;
    if (!retry && !skill) {
      setNotice('먼저 궁금한 역량을 골라 주세요.');
      setPicker(true);
      return;
    }
    const previous =
      !asksForExample(question) &&
      latest?.answer &&
      latest.input.skill === skill
        ? latest.input.question
        : undefined;
    const input = retry
      ? latest?.input
      : skill
        ? { skill, question, previous }
        : undefined;
    if (!input) return;
    const before = retry ? turns.slice(0, -1) : turns;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setNotice('');
    setPicker(false);
    setSelected(input.skill);
    setTurns([...before, { input }]);
    if (!retry) setDraft('');
    try {
      const answer = await ask(
        input,
        AbortSignal.any([controller.signal, AbortSignal.timeout(52000)]),
      );
      if (answer.skill !== input.skill) throw new Error('응답 역량 불일치');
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
          <div className="pb-5">
            <h3 className="mb-1 text-[1.0625rem] font-bold text-ink">
              어떤 점수가 궁금하세요?
            </h3>
            <p className="text-[0.9rem] text-muted">
              역량을 고르거나 점수로 물어보세요. 이번 풀이에서 바꿀 부분을 함께
              찾아볼게요.
            </p>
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
              <div className="mt-5 flex flex-wrap items-center gap-1.5 font-bold text-ink">
                <Sparkles size={16} className="text-blue" aria-hidden />
                {input.skill}{' '}
                <span className="text-blue-hover">
                  {asksForExample(input.question)
                    ? '고득점 풀이 예시'
                    : scores[input.skill] + '점'}
                </span>
                {answer?.state === 'example' && (
                  <span className="ml-auto rounded-control bg-soft px-2 py-0.5 text-[0.78rem] font-medium text-muted">
                    연습용
                  </span>
                )}
                {answer?.state === 'answered' && (
                  <span className="ml-auto text-[0.8125rem] font-medium text-muted">
                    {answer.source === 'grade'
                      ? '채점 근거'
                      : '프롬프트 ' + answer.source.slice(1)}
                  </span>
                )}
              </div>
              {answer ? (
                <Reply answer={answer} />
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
                  {asksForExample(input.question)
                    ? '고득점 풀이 예시를 준비하고 있어요.'
                    : '풀이 기록을 확인하고 있어요.'}
                </p>
              )}
            </div>
          ))}
        </div>
        {!latest && (
          <div className="grid grid-cols-2 gap-2">
            {SKILLS.map((name) => (
              <button
                type="button"
                key={name}
                onClick={() => choose(name)}
                aria-pressed={skill === name}
                className="flex min-w-0 flex-wrap items-center justify-between gap-1 rounded-control border border-line bg-surface px-3 py-3 text-[0.9rem] font-semibold text-ink transition-colors hover:border-blue hover:bg-blue-selected aria-pressed:border-blue aria-pressed:bg-blue-selected"
              >
                <span>{name}</span>
                <span className="font-bold text-blue-hover tabular-nums">
                  {scores[name]}점
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="shrink-0 px-4 pb-4 pt-2"
      >
        {latest && (
          <div className="mb-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-control bg-blue-selected px-3 py-1.5 text-[0.825rem] font-semibold text-blue-hover"
              aria-expanded={choosing}
              onClick={() => setPicker(!picker)}
            >
              {skill ?? '역량 선택'}
              <ChevronDown size={14} />
            </button>
            {!picker && !busy && !draft.trim() && (
              <button
                type="button"
                onClick={prepareExample}
                className="inline-flex items-center gap-1.5 rounded-control border border-blue-border px-2.5 py-1.5 text-[0.825rem] font-semibold text-blue-hover hover:bg-blue-selected"
              >
                <Sparkles size={14} aria-hidden />
                고득점 예시
              </button>
            )}
            {picker && (
              <div className="flex flex-wrap gap-1.5">
                {SKILLS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="rounded-control border border-line px-2 py-1 text-[0.8rem] hover:border-blue"
                    onClick={() => choose(name)}
                  >
                    {name} {scores[name]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {(unavailable || notice) && (
          <p className="mb-2 text-[0.85rem] text-muted" role="status">
            {unavailable || notice}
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
            placeholder="점수나 프롬프트에 대해 물어보세요"
            onChange={(e) => {
              setDraft(e.target.value);
              setNotice('');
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
        <p className="mt-2 text-center text-[0.775rem] text-muted">
          {asksForExample(draft)
            ? '질문과 연습 자료를 RAON에 보내요'
            : '질문과 풀이 근거를 RAON에 보내요'}{' '}
          · 요청 2회
        </p>
      </form>
    </aside>
  );
}
