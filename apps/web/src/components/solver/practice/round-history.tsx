'use client';
import { useLayoutEffect, useRef } from 'react';
import type { ReviewRound } from '@project-c/contracts';

import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { axes } from '../../report/triangle-scores';
import styles from './round-history.module.css';

export type Entry = Omit<ReviewRound, 'attemptId'> & {
  attemptId?: string;
  href: string;
  focus?: string;
  marks?: readonly string[];
};
const colors = { 기술: '#52743e', 의도: '#d96c1b', 인지: '#79669d' };
const ticks = [0, 25, 50, 75, 100];
const y = (score: number) => 152 - 1.35 * score;

interface RoundSelection {
  entries: Entry[];
  index: number;
  select: (i: number) => void;
}

function RoundChart({ entries, index, select }: RoundSelection) {
  const position = (i: number) => ((i + 0.5) * 100) / entries.length + '%';
  const stride = Math.ceil(entries.length / 5);
  return (
    <div className={styles.plot}>
      <svg width="27" height="164" aria-hidden="true">
        {ticks.map((n) => (
          <text key={n} x="0" y={y(n) + 4} fill="#716f63" fontSize="10">
            {n}
          </text>
        ))}
      </svg>
      <div
        className={styles.chart}
        role="group"
        aria-label="회차별 점수 그래프"
      >
        <svg width="100%" height="164" aria-hidden="true">
          {ticks.map((n) => (
            <line
              key={n}
              x1="0"
              x2="100%"
              y1={y(n)}
              y2={y(n)}
              stroke="#e8e6dd"
              strokeDasharray={n ? '3 4' : undefined}
            />
          ))}
          <rect
            x="-14"
            style={{ transform: 'translateX(' + position(index) + ')' }}
            y="4"
            width="28"
            height="150"
            rx="10"
            fill="#edf1e4"
          />
          {axes.map((axis) => (
            <g key={axis} stroke={colors[axis]}>
              {entries.slice(1).map((e, i) => (
                <line
                  key={e.round}
                  x1={position(i)}
                  y1={y(entries[i].scores[axis])}
                  x2={position(i + 1)}
                  y2={y(e.scores[axis])}
                  strokeWidth="2.5"
                />
              ))}
              {entries.map((e, i) => (
                <circle
                  key={e.round}
                  cx={position(i)}
                  cy={y(e.scores[axis])}
                  r={i === index ? 5 : 3.5}
                  fill={i === index ? colors[axis] : 'white'}
                  strokeWidth="2"
                />
              ))}
            </g>
          ))}
        </svg>
        {entries.map((e, i) => (
          <button
            type="button"
            key={e.round}
            aria-pressed={i === index}
            style={{ left: position(i), width: 100 / entries.length + '%' }}
            onClick={() => select(i)}
            aria-label={
              e.round +
              '회차 ' +
              axes.map((a) => a + ' ' + e.scores[a] + '점').join(', ')
            }
          >
            <span
              hidden={
                i !== index &&
                (i % stride !== 0 || Math.abs(i - index) < stride)
              }
            >
              {e.round}회차
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ScoreTable({ entries, index, select }: RoundSelection) {
  const viewport = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    const el = viewport.current;
    const frame = el?.parentElement;
    if (!el || !frame) return;
    let max = el.scrollWidth - el.clientWidth;
    const edges = () => {
      const fade = (distance: number) =>
        String(Math.min(1, Math.max(0, distance / 24)));
      frame.style.setProperty('--before', fade(el.scrollLeft));
      frame.style.setProperty('--after', fade(max - el.scrollLeft));
    };
    const observer = new ResizeObserver(() => {
      const atEnd = max > 0 && el.scrollLeft >= max - 1;
      max = el.scrollWidth - el.clientWidth;
      if (atEnd) el.scrollLeft = max;
      edges();
    });
    observer.observe(el);
    edges();
    el.addEventListener('scroll', edges, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', edges);
    };
  }, [entries.length]);

  useLayoutEffect(() => {
    const el = viewport.current;
    const cell = el?.querySelector<HTMLElement>('th[aria-current]');
    const axis = cell?.parentElement?.firstElementChild;
    if (!el || !cell || !axis) return;
    const start = el.scrollLeft;
    const max = el.scrollWidth - el.clientWidth;
    const margin = Math.min(
      44,
      Math.max(0, (el.clientWidth - axis.clientWidth - cell.offsetWidth) / 2),
    );
    const left = cell.offsetLeft - axis.clientWidth - margin;
    const right = cell.offsetLeft + cell.offsetWidth + margin - el.clientWidth;
    const target = Math.max(
      0,
      Math.min(max, Math.min(left, Math.max(start, right))),
    );
    const animate =
      mounted.current &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mounted.current = true;
    if (!animate || Math.abs(target - start) < 1) {
      el.scrollLeft = target;
      return;
    }

    // 사용자가 스크롤을 시작하면 회차 선택으로 시작한 이동을 즉시 중단한다.
    const begin = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin) / 280));
      el.scrollLeft = target + (start - target) * (1 - t) ** 3;
      if (t < 1) animation = requestAnimationFrame(tick);
    };
    let animation = requestAnimationFrame(tick);
    const cancel = () => cancelAnimationFrame(animation);
    const events = ['wheel', 'pointerdown', 'touchstart', 'keydown'];
    events.forEach((event) =>
      el.addEventListener(event, cancel, { passive: true }),
    );
    return () => {
      cancel();
      events.forEach((event) => el.removeEventListener(event, cancel));
    };
  }, [index, entries.length]);

  return (
    <div className={styles.edges}>
      <div className={styles.viewport} ref={viewport}>
        <table
          className={styles.changes}
          aria-label="회차별 역량 점수"
          style={{
            width:
              'max(100%, calc(var(--axis) + ' +
              entries.length +
              ' * max(52px, (100% - var(--axis)) / var(--visible))))',
          }}
        >
          <thead>
            <tr>
              <th scope="col">역량</th>
              {entries.map((e, i) => (
                <th
                  key={e.round}
                  scope="col"
                  aria-current={i === index ? 'true' : undefined}
                >
                  <button
                    type="button"
                    onClick={() => select(i)}
                    aria-pressed={i === index}
                  >
                    {e.round}회차
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {axes.map((axis) => (
              <tr key={axis}>
                <th scope="row">
                  <i style={{ background: colors[axis] }} />
                  {axis}
                </th>
                {entries.map((e, i) => (
                  <td key={e.round} data-selected={i === index}>
                    {e.scores[axis]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RoundHistory({
  entries,
  current: index,
  select,
  baseline,
  example = false,
}: {
  entries: Entry[];
  current: number;
  select: (index: number) => void;
  baseline?: number;
  example?: boolean;
}) {
  const selected = entries[index];
  if (!selected || entries.length < 2) return null;
  const first = entries[baseline ?? 0];
  const previous = entries[baseline ?? index - 1];
  const base = previous ?? first;
  const gains = axes
    .map((axis) => ({
      axis,
      delta: selected.scores[axis] - first.scores[axis],
    }))
    .sort((a, b) => b.delta - a.delta);
  const best = gains[0];
  return (
    <section id="rounds" className={styles.history} aria-label="회차별 변화">
      <div className={styles.left}>
        <div className={styles.heading}>
          <h2>풀이 변화</h2>
          {example && <small>{entries.length}회</small>}
          {entries.length >= 5 && (
            <div className={styles.pager}>
              <button
                aria-label="이전 회차"
                disabled={!index}
                onClick={() => select(index - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                aria-label="다음 회차"
                disabled={index === entries.length - 1}
                onClick={() => select(index + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>
        <p key={selected.round}>
          {index === 0 && baseline === undefined ? (
            '첫 풀이에서 받은 점수예요.'
          ) : best.delta > 0 ? (
            <>
              {first.round}회차보다{' '}
              <strong>
                {best.axis} 점수가 {best.delta}점
              </strong>{' '}
              올랐어요.
            </>
          ) : gains.every((g) => g.delta === 0) ? (
            first.round + '회차와 세 역량 점수가 같아요.'
          ) : (
            first.round + '회차와 비교해 달라진 점을 확인해 보세요.'
          )}
        </p>
        <RoundChart entries={entries} index={index} select={select} />
      </div>
      <div className={styles.detail} aria-live="polite">
        <div className={styles.heading}>
          <h3>{example ? '역량별 점수' : selected.round + '회차'}</h3>
          {!example && <small>{selected.label}</small>}
          {!example && previous && (
            <small className={styles.compare}>{base.round}회차 대비</small>
          )}
        </div>
        {example ? (
          <ScoreTable entries={entries} index={index} select={select} />
        ) : (
          <>
            <div className={styles.metrics}>
              {axes.map((a) => {
                const n = selected.scores[a] - base.scores[a];
                return (
                  <div key={a}>
                    <span>
                      <i style={{ background: colors[a] }} />
                      {a}
                    </span>
                    <b>{selected.scores[a]}</b>
                    {previous && (
                      <em data-sign={Math.sign(n)}>
                        {n > 0 ? '+' : ''}
                        {n}
                      </em>
                    )}
                  </div>
                );
              })}
            </div>
            <p>{selected.summary}</p>
            <p className={styles.next}>
              <strong>다음 목표</strong> {selected.next}
            </p>
          </>
        )}
        <a
          href={selected.href}
          onClick={() => {
            if (selected.attemptId)
              try {
                sessionStorage.setItem('review:' + selected.attemptId, 'open');
              } catch {
                /* 기존 해설은 그대로 읽을 수 있다. */
              }
          }}
        >
          {selected.round}회차 리뷰 보기 <ArrowRight size={16} />
        </a>
      </div>
    </section>
  );
}
