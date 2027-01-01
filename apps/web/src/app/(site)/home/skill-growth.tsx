import { useState } from 'react';
import { axes } from '@/components/report/triangle-scores';
import type { dailyScores } from './practice-visuals';
import { dayLabel } from './practice-charts';
import styles from './skill-growth.module.css';

type Series = ReturnType<typeof dailyScores>;

export function SkillGrowth({ series }: { series: Series }) {
  const [selected, setSelected] = useState<string>();
  const last = series.at(-1);
  const first = series[0];
  const current = series.find((item) => item.date === selected) ?? last;
  const start = first ? Date.parse(first.date) : 0;
  const duration = last ? Date.parse(last.date) - start : 0;
  const position = (date: string) =>
    duration ? (Date.parse(date) - start) / duration : 0.5;
  const ticks = series.filter((item, index) => {
    if (!index || item === last) return true;
    const x = position(item.date);
    return [0.25, 0.5, 0.75].some(
      (tick) =>
        x >= tick &&
        x < tick + 0.085 &&
        position(series[index - 1].date) < tick,
    );
  });
  function inspect(x: number) {
    const nearest = series.reduce((best, sample) =>
      Math.abs(position(sample.date) - x) < Math.abs(position(best.date) - x)
        ? sample
        : best,
    );
    setSelected(nearest.date);
  }
  function pointAt(event: React.PointerEvent<HTMLInputElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    inspect((event.clientX - rect.left) / rect.width);
  }
  return (
    <section className={styles.growth} aria-label="날짜별 역량 변화">
      <header>
        <h3>역량 성장 기록</h3>
        {current && (
          <time dateTime={current.date}>{dayLabel(current.date)}</time>
        )}
      </header>
      {current && first ? (
        <>
          <dl className={styles.values}>
            {axes.map((axis) => {
              const score = current.scores[axis];
              const diff = score - first.scores[axis];
              return (
                <div key={axis} data-axis={axis}>
                  <dt>{axis}</dt>
                  <dd>
                    {score}점{' '}
                    {series.length > 1 && (
                      <small>
                        {diff > 0 ? '+' : ''}
                        {diff}
                      </small>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          <div className={styles.plot}>
            {[0, 25, 50, 75, 100].map((value) => (
              <span
                key={value}
                className={styles.grid}
                style={{ bottom: value + '%' }}
              >
                {value}
              </span>
            ))}
            <svg
              viewBox="0 0 1000 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {axes.map((axis) => (
                <polyline
                  key={axis}
                  data-axis={axis}
                  vectorEffect="non-scaling-stroke"
                  points={series
                    .map(
                      ({ date, scores }) =>
                        position(date) * 1000 + ',' + (100 - scores[axis]),
                    )
                    .join(' ')}
                />
              ))}
            </svg>
            <div
              className={styles.cursor}
              style={{ left: position(current.date) * 100 + '%' }}
            />
            {axes.map((axis) => (
              <i
                key={axis}
                data-axis={axis}
                style={{
                  left: position(current.date) * 100 + '%',
                  bottom: current.scores[axis] + '%',
                }}
              />
            ))}
            {ticks.map(({ date }) => (
              <time
                key={date}
                dateTime={date}
                style={{ left: position(date) * 100 + '%' }}
              >
                {Number(date.slice(5, 7))}.{Number(date.slice(8))}
              </time>
            ))}
            <input
              type="range"
              min={0}
              max={series.length - 1}
              value={series.indexOf(current)}
              aria-label="평가 날짜"
              aria-valuetext={
                current.date +
                ' ' +
                axes
                  .map((axis) => axis + ' ' + current.scores[axis] + '점')
                  .join(', ')
              }
              onPointerMove={pointAt}
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.focus({ preventScroll: true });
                pointAt(event);
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === 'mouse') setSelected(undefined);
              }}
              onChange={(event) =>
                setSelected(series[event.currentTarget.valueAsNumber]?.date)
              }
            />
          </div>
          <p>
            {series.length > 1
              ? dayLabel(first.date) +
                ' 첫 평가 대비 · 하루에 여러 번 평가받은 날은 마지막 점수를 표시해요.'
              : '다음 평가를 받으면 첫 점수와 비교할 수 있어요.'}
          </p>
        </>
      ) : (
        <div className={styles.empty}>
          평가를 받으면 기술·의도·인지 점수가 날짜별로 쌓여요.
        </div>
      )}
    </section>
  );
}
