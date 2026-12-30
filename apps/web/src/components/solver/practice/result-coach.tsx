'use client';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, ChevronRight, LoaderCircle } from 'lucide-react';
import { coachingAction, type WrittenQuestion } from '@project-c/contracts';
import { Mascot } from '@/app/(site)/home/mascot';
import { axes } from '../../report/triangle-scores';
import { CoachingMarkdown } from './coaching-markdown';
import { api, describe } from './api';
import { RoundHistory, type Entry } from './round-history';
import styles from './result-coach.module.css';

type Turn = { question: string; reply: string; round: number; error?: boolean };
function comparison(from: Entry, to: Entry) {
  return axes
    .map((a) => ({ axis: a, delta: to.scores[a] - from.scores[a] }))
    .sort((a, b) => b.delta - a.delta);
}
function openReview(entry: Entry) {
  if (entry.attemptId)
    try {
      sessionStorage.setItem('review:' + entry.attemptId, 'open');
    } catch {
      /* 저장한 리뷰는 그대로 표시한다. */
    }
  location.assign(entry.href);
}

const verdicts = [
  { mark: '!!', label: '탁월' },
  { mark: '!', label: '좋은 수' },
  { mark: '✓', label: '무난한 수' },
  { mark: '?!', label: '아쉬운 수' },
  { mark: '??', label: '블런더' },
];

function VerdictSummary({
  entry,
  marks,
}: {
  entry: Entry;
  marks: readonly string[];
}) {
  const groups = verdicts
    .map(({ mark, label }) => ({
      mark,
      label,
      count: marks.filter((value) => value === mark).length,
      step: marks.indexOf(mark) + 1,
    }))
    .filter(({ count }) => count > 0);
  const highlights = groups.filter(
    ({ mark }) => mark === '!!' || mark === '??',
  );
  const headline = highlights.length ? highlights : groups.slice(0, 2);
  return (
    <>
      <h2>
        {headline
          .map(({ label, count }) => label + ' ' + count + '개')
          .join(', ')}
        !
      </h2>
      <p>
        {marks.length === 1
          ? '이 장면을 같이 볼까요?'
          : '어떤 장면부터 볼까요?'}
      </p>
      <div
        className={styles.verdicts}
        aria-label={entry.round + '회차 판정'}
        role="group"
      >
        {groups.map(({ mark, label, count, step }) => (
          <button
            key={mark}
            type="button"
            aria-label={label + ' ' + count + '개, 첫 장면 보기'}
            onClick={() =>
              openReview({ ...entry, href: entry.href + '&step=' + step })
            }
          >
            <span data-mark={mark} aria-hidden="true">
              {mark}
            </span>
            {label}
            <b>{count}개</b>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    </>
  );
}

export function ResultCoach({
  entries,
  current,
  exampleId,
  report,
  files,
}: {
  entries: Entry[];
  current: number;
  exampleId?: string;
  report: (entry: Entry) => ReactNode;
  files?: ReactNode;
}) {
  const [index, setIndex] = useState(current);
  const [baseline, setBase] = useState<number>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const feed = useRef<HTMLDivElement>(null);
  const active = entries[index];
  const first = entries[0];
  const best = comparison(first, active)[0];
  const previous = entries[index - 1];
  const opportunities = entries
    .slice(1)
    .map((to, i) => ({ index: i + 1, ...comparison(entries[i], to)[0] }))
    .sort((a, b) => b.delta - a.delta);
  const top = opportunities[0];

  const lead =
    previous && best.delta > 0
      ? first.round +
        '회차보다 ' +
        best.axis +
        ' 점수가 ' +
        best.delta +
        '점 올랐어요.'
      : active.round + '회차에서 눈에 띈 점이에요.';
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const el = feed.current;
    if (el) el.scrollTop = turns.length || busy ? el.scrollHeight : 0;
  }, [turns, busy]);
  function select(i: number, base?: number) {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setIndex(i);
    setBase(base);
  }
  function focusChart() {
    document.getElementById('rounds')?.scrollIntoView({ block: 'nearest' });
  }
  function compare(start: number, end: number, question: string) {
    const from = entries[start],
      to = entries[end];
    const gains = comparison(from, to);
    const changes = gains
      .map(
        ({ axis, delta }) => axis + ' ' + (delta > 0 ? '+' : '') + delta + '점',
      )
      .join(', ');
    select(end, start);
    setTurns((t) => [
      ...t,
      {
        question,
        round: to.round,
        reply:
          from.round +
          '회차 → ' +
          to.round +
          '회차\n\n**' +
          changes +
          '**\n\n' +
          to.summary,
      },
    ]);
    focusChart();
  }
  async function send() {
    const question = draft.trim();
    if (!question || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(50000),
    ]);
    setBusy(true);
    setDraft('');
    const last = turns.at(-1);
    const input: WrittenQuestion = {
      question,
      explore: true,
      previous:
        last && !last.error && last.round === active.round
          ? { question: last.question, reply: last.reply }
          : undefined,
    };
    const append = (reply: string, round = active.round, error = false) =>
      setTurns((t) => [...t, { question, reply, round, error }]);
    try {
      const result = active.attemptId
        ? await api(
            '/' + active.attemptId + '/analysis/written/chat',
            coachingAction,
            input,
            undefined,
            signal,
          )
        : await askExample(exampleId, active.round, input, signal);
      if (controller.signal.aborted) return;
      const target = result.round
        ? entries.findIndex((r) => r.round === result.round)
        : index;
      const base = entries.findIndex((r) => r.round === result.base);
      if (result.action === 'answer') {
        append(result.reply);
        return;
      }
      if (
        target < 0 ||
        (result.action === 'compare' && (base < 0 || target === base))
      ) {
        append('이 기록에서 해당 회차를 찾지 못했어요.', active.round, true);
        return;
      }
      if (result.action === 'review') {
        openReview(entries[target]);
        return;
      }
      if (result.action === 'compare') {
        compare(base, target, question);
        return;
      }
      setIndex(target);
      setBase(undefined);
      append(
        result.reply + ' ' + entries[target].summary,
        entries[target].round,
      );
      focusChart();
    } catch (error) {
      if (!controller.signal.aborted) {
        append(
          error instanceof OfflineError
            ? '지금은 라온에 연결할 수 없어요. 아래에서 회차 비교와 리뷰를 열 수 있어요.'
            : describe(error),
          active.round,
          true,
        );
        setDraft(question);
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <>
      <aside
        className={styles.agent}
        data-review-agent=""
        aria-label="라온과 풀이 복기"
      >
        <div ref={feed} className={styles.feed}>
          <Mascot typing={busy} />
          <div className={styles.intro}>
            {active.marks?.length ? (
              <VerdictSummary entry={active} marks={active.marks} />
            ) : (
              <>
                <h2>{lead}</h2>
                <p>{active.next}</p>
              </>
            )}
            <button
              type="button"
              className={styles.startReview}
              onClick={() => openReview(active)}
            >
              풀이 리뷰 시작하기 <ArrowRight size={18} />
            </button>
          </div>
          <div role="log" aria-live="polite">
            {turns.map((t, i) => (
              <div key={i}>
                <p className={styles.mine}>{t.question}</p>
                <div className={styles.answer}>
                  <CoachingMarkdown text={t.reply} />
                </div>
              </div>
            ))}
            {busy && (
              <p className={styles.loading}>
                <LoaderCircle className="animate-spin" size={16} />
                풀이 기록을 확인하고 있어요.
              </p>
            )}
          </div>
        </div>
        <div className={styles.options}>
          {index > 0 && (
            <button onClick={() => compare(0, index, '첫 풀이와 비교해 줘')}>
              첫 풀이와 비교
            </button>
          )}
          {top && top.delta > 0 && (
            <button
              onClick={() =>
                compare(
                  top.index - 1,
                  top.index,
                  '가장 많이 오른 구간을 보여줘',
                )
              }
            >
              가장 많이 오른 구간
            </button>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            aria-label="라온에게 질문"
            placeholder={active.round + '회차 풀이에 대해 물어보세요'}
            rows={2}
            maxLength={600}
            value={draft}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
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
          <button disabled={busy || !draft.trim()} aria-label="질문 보내기">
            <ArrowUp size={20} />
          </button>
        </form>
      </aside>
      {report(active)}
      <RoundHistory
        current={index}
        select={select}
        entries={entries}
        baseline={baseline}
        example={!!exampleId}
      />
      {index === current ? (
        files
      ) : files && active.attemptId ? (
        <a
          className="font-semibold underline"
          href={active.href.replace('/review?attempt=', '/solve?attempt=')}
        >
          {active.round}회차 제출 파일 보기
        </a>
      ) : null}
    </>
  );
}

class OfflineError extends Error {}
async function askExample(
  caseId: string | undefined,
  selected: number,
  input: WrittenQuestion,
  signal: AbortSignal,
) {
  const res = await fetch('/api/review-coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseId, selected, input }),
    signal,
  });
  if (res.status === 503) throw new OfflineError();
  if (!res.ok) throw new Error();
  return coachingAction.parse(await res.json());
}
