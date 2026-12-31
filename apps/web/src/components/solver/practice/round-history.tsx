'use client';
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
export function RoundHistory({
  entries,
  current: index,
  select,
  baseline,
  showScores = true,
}: {
  entries: Entry[];
  current: number;
  select: (index: number) => void;
  baseline?: number;
  showScores?: boolean;
}) {
  const selected = entries[index];
  if (!selected || (showScores && entries.length < 2)) return null;
  const start = Math.max(0, Math.min(index - 2, entries.length - 5));
  const shown = entries.slice(start, start + 5);
  const first = entries[baseline ?? 0];
  const previous = entries[baseline ?? index - 1];
  const base = previous ?? first;
  const x = (i: number) => 30 + (340 * i) / (shown.length - 1);
  const y = (n: number) => 152 - 1.35 * n;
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
          <small>총 {entries.length}회</small>
          {entries.length > 5 && (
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
        {showScores ? (
          <>
            {' '}
            <p>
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
            <div className={styles.chart}>
              <svg viewBox="0 0 400 164" aria-hidden="true">
                {[0, 25, 50, 75, 100].map((n) => (
                  <g key={n}>
                    <text x="0" y={y(n) + 4} fill="#827f70" fontSize="10">
                      {n}
                    </text>
                    <line
                      x1="27"
                      x2="384"
                      y1={y(n)}
                      y2={y(n)}
                      stroke="#e8e6dd"
                      strokeDasharray={n ? '3 4' : undefined}
                    />
                  </g>
                ))}
                <rect
                  x={x(index - start) - 14}
                  y="4"
                  width="28"
                  height="150"
                  rx="10"
                  fill="#edf1e4"
                />
                {axes.map((axis) => (
                  <g key={axis} stroke={colors[axis]}>
                    <polyline
                      points={shown
                        .map((e, i) => x(i) + ',' + y(e.scores[axis]))
                        .join(' ')}
                      fill="none"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                    />
                    {shown.map((e, i) => (
                      <circle
                        key={e.round}
                        cx={x(i)}
                        cy={y(e.scores[axis])}
                        r={e === selected ? 5 : 3.5}
                        fill={e === selected ? colors[axis] : 'white'}
                        strokeWidth="2"
                      />
                    ))}
                  </g>
                ))}
              </svg>
              {shown.map((e, i) => (
                <button
                  type="button"
                  key={e.round}
                  aria-pressed={e === selected}
                  style={{ left: x(i) / 4 + '%' }}
                  onClick={() => select(start + i)}
                  aria-label={
                    e.round +
                    '회차 ' +
                    axes.map((a) => a + ' ' + e.scores[a] + '점').join(', ')
                  }
                >
                  <span>{e.round}회차</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className={styles.rounds}>
            {shown.map((entry, i) => (
              <button
                key={entry.round}
                type="button"
                aria-pressed={entry === selected}
                onClick={() => select(start + i)}
              >
                {entry.round}회차
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={styles.detail} aria-live="polite">
        <div className={styles.heading}>
          <h3>{selected.round}회차</h3>
          {selected.label && <small>{selected.label}</small>}
          {showScores && previous && (
            <small className={styles.compare}>{base.round}회차 대비</small>
          )}
        </div>
        {showScores && (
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
        )}
        <p>{selected.summary}</p>
        <p className={styles.next}>
          <strong>다음 목표</strong> {selected.next}
        </p>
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
