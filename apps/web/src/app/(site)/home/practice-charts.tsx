import type { WrittenGrade } from '@project-c/contracts';
import Image from 'next/image';
import { useState, useRef, useEffect, useCallback } from 'react';
import {
  IconCalendar,
  IconChevronLeft,
  IconChevronRight,
  IconRestore,
  IconRotate360,
} from '@tabler/icons-react';
import type { mountTowers } from './tower-view';
import { axes, type TriangleScores } from '@/components/report/triangle-scores';
import {
  pyramidBlocks,
  scoreLabel,
  type monthlyTowers,
} from './practice-visuals';
import styles from './practice-trail.module.css';

export function dayLabel(date: string): string {
  return Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8)) + '일';
}

export function TowerMonth({
  month,
  today,
  due,
  sample,
}: {
  month: ReturnType<typeof monthlyTowers>;
  today: string;
  due?: string;
  sample: boolean;
}) {
  const [chosen, setChosen] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const perch = month.days.some((day) => day.date === chosen)
    ? (chosen ?? month.perch)
    : month.perch;
  const day = month.days.find((item) => item.date === (hovered ?? perch));
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<ReturnType<typeof mountTowers>>(undefined);
  const [ready, setReady] = useState(false);
  const choose = useCallback((date: string) => {
    setHovered(undefined);
    setChosen((previous) => (previous === date ? undefined : date));
  }, []);
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let stopped = false;
    void import('./tower-view')
      .then(({ mountTowers }) => {
        if (stopped) return;
        const parent = target.parentElement!;
        const scene = mountTowers({
          days: month.days,
          canvas: target,
          today,
          dates: Array.from(parent.querySelectorAll('li button')),

          hover: setHovered,
          choose,
        });
        if (scene) {
          view.current = scene;
          scene.perch(month.perch);
          setReady(true);
        } else setReady(false);
      })
      .catch(() => {
        if (!stopped) setReady(false);
      });
    return () => {
      stopped = true;
      view.current?.dispose();
      view.current = undefined;
    };
  }, [month.days, month.perch, today, choose]);
  useEffect(() => {
    view.current?.perch(perch);
  }, [ready, perch, month.days]);
  useEffect(() => {
    view.current?.highlight(hovered);
  }, [ready, hovered]);
  return (
    <div className={styles.activity}>
      <header className={styles.heading}>
        <h2>{Number(today.slice(5, 7))}월 연습</h2>
        {sample && <small>예시 기록</small>}
        <span aria-live="polite">
          {day &&
            dayLabel(day.date) +
              ' · ' +
              (day.date > today ? '예정' : day.count + '개 제출')}
        </span>
      </header>
      <div className={styles.garden} data-live={ready}>
        <canvas ref={canvas} aria-hidden="true" />
        <ol className={styles.month} aria-label="이번 달 날짜별 제출 수">
          {month.days.map(({ date, weekday, count, floors }, index) => (
            <li
              key={date}
              style={
                index === 0
                  ? { gridColumnStart: '월화수목금토일'.indexOf(weekday) + 1 }
                  : undefined
              }
            >
              <button
                type="button"
                aria-current={date === today ? 'date' : undefined}
                aria-pressed={chosen === date}
                disabled={date > today}
                aria-label={
                  dayLabel(date) +
                  ', ' +
                  (date > today ? '예정' : '제출 ' + count + '개') +
                  (date === due ? ', 지원 마감' : '')
                }
                onFocus={() => setHovered(date)}
                onBlur={() => setHovered(undefined)}
                onMouseEnter={() => setHovered(date)}
                onMouseLeave={() => setHovered(undefined)}
                onClick={() => choose(date)}
              >
                {!ready && floors > 0 && (
                  <Image
                    alt=""
                    unoptimized
                    loading="eager"
                    width={288}
                    height={720}
                    src={
                      '/practice/towers/' +
                      floors +
                      (date === perch ? 'c' : '') +
                      '.webp'
                    }
                  />
                )}
                <span>
                  {index + 1}
                  {date === due && <i />}
                </span>
              </button>
            </li>
          ))}
        </ol>
        {ready && (
          <div className={styles.orbit}>
            <span>
              <IconRotate360 size={17} /> 드래그로 회전
            </span>
            <button
              aria-label="왼쪽으로 회전"
              title="왼쪽으로 회전"
              type="button"
              onClick={() => view.current?.rotate(-1)}
            >
              <IconChevronLeft size={17} />
            </button>
            <button
              aria-label="오른쪽으로 회전"
              title="오른쪽으로 회전"
              type="button"
              onClick={() => view.current?.rotate(1)}
            >
              <IconChevronRight size={17} />
            </button>
            <button
              aria-label="위에서 보기"
              title="위에서 보기"
              type="button"
              onClick={() => view.current?.reset(true)}
            >
              <IconCalendar size={17} />
            </button>
            <button
              aria-label="시점 초기화"
              title="시점 초기화"
              type="button"
              onClick={() => view.current?.reset()}
            >
              <IconRestore size={17} />
            </button>
          </div>
        )}
      </div>
      {!month.total && (
        <p className={styles.hint}>문제를 제출하면 그날의 캣타워가 높아져요.</p>
      )}
    </div>
  );
}

const FULL = { 기술: 100, 의도: 100, 인지: 100 };

const STONE_COLORS = [
  '#efc17d',
  '#e7b260',
  '#edbf79',
  '#f6cf8a',
  '#e5a956',
  '#f2c582',
  '#eab465',
];

export function SkillPyramid({
  grade,
  latest,
}: {
  grade?: WrittenGrade;
  latest?: TriangleScores;
}) {
  const scores = latest ?? grade?.scores;
  const [active, setActive] = useState<keyof TriangleScores>();
  const blocks = pyramidBlocks(scores ?? FULL);

  return (
    <div className={styles.comparison}>
      <div className={styles.pyramid}>
        <div className={styles.stones} aria-hidden="true" data-empty={!scores}>
          <svg viewBox="0 0 350 252">
            <ellipse
              cx="175"
              cy="219"
              rx="130"
              ry="9"
              fill="#83561c"
              opacity=".12"
            />
            {blocks.map(({ id, axis, tint, x, y, angle, scale, damage }) => {
              const chipped = damage === 'chipped';
              const color = STONE_COLORS[id % STONE_COLORS.length];
              return (
                <g
                  key={id}
                  className={styles.block}
                  data-axis={axis}
                  data-focus={active && active === axis}
                  style={{
                    transform: `translate(${x}px,${y}px) rotate(${angle}deg) scale(${x < 175 ? -scale : scale},${scale})`,
                  }}
                >
                  <path
                    d={
                      chipped
                        ? 'M-11 -8L2 -9 11 1 10 9H-10Z'
                        : 'M-11 -8H10.7L10 9.5H-10.5Z'
                    }
                    fill="#bf8748"
                    style={{
                      fill: tint
                        ? `color-mix(in srgb,var(--edge-stone) ${tint * 87}%,#bf8748)`
                        : undefined,
                    }}
                  />
                  <path
                    d={
                      chipped
                        ? 'M-11 -7L1 -7 6 -1 10 1 9 7H-10.8Z'
                        : 'M-11 -7H10.5L10 7.5H-10.8Z'
                    }
                    fill={color}
                    style={{
                      fill: tint
                        ? `color-mix(in srgb,var(--corner) ${tint * 94}%,${color})`
                        : color,
                    }}
                  />
                  <path
                    d={
                      chipped
                        ? 'M-11 -7L-10 -10H3L11 -1V2L6 0 1 -7Z'
                        : 'M-11 -7L-10 -10H10L10.7 -7Z'
                    }
                    fill="#ffde9e"
                    style={{
                      fill: tint
                        ? `color-mix(in srgb,var(--corner) ${tint * 64}%,#ffde9e)`
                        : undefined,
                    }}
                  />
                  {chipped && (
                    <path d="M2 -6L-1 0 1 2 -3 6 0 2 -2 0Z" fill="#b27c3a" />
                  )}
                  <path d="M-10.3 -6.8V7" stroke="#fff2c5" opacity=".5" />
                </g>
              );
            })}
          </svg>
        </div>
        {axes.map((axis) => {
          const label = scores ? scoreLabel(scores, axis) : '';
          return (
            <button
              key={axis}
              type="button"
              disabled={!grade}
              data-axis={axis}
              aria-pressed={axis === active}
              onClick={() => setActive(axis === active ? undefined : axis)}
            >
              <span>{axis}</span>
              <b>{scores ? scores[axis] + '점' : '—'}</b>
              {label && <small>{label}</small>}
            </button>
          );
        })}
      </div>
      {grade && (
        <p aria-live="polite">
          {active ? (
            <>
              <strong>{active}</strong> {grade.feedback[active]}
            </>
          ) : (
            grade.summary
          )}
        </p>
      )}
    </div>
  );
}
