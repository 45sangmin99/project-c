import {
  IconArrowUpRight,
  IconCalendar,
  IconChevronDown,
  IconInfoCircle,
  IconTargetArrow,
  IconTrophy,
} from '@tabler/icons-react';
import { useInView } from 'motion/react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Icon } from '../ui/icon';
import type { PastAttempt } from './growth-history';
import { REFERENCE_SCORE, ResultRadar } from './result-radar';
import { SKILLS, type SkillScores } from './skills';
import styles from './growth-chart.module.css';

const TICKS = [0, 20, 40, 60, 80, 100];

interface GrowthChartProps {
  /** 채점이 끝난 기록만 최신순으로 받는다. */
  readonly attempts: readonly PastAttempt[];
}

// 리포트별 가중치와 구분하기 위해 여섯 역량의 단순 평균을 표시한다.
function average(scores: SkillScores): number {
  return SKILLS.reduce((sum, skill) => sum + scores[skill], 0) / SKILLS.length;
}

function Change({ value }: { readonly value: number }) {
  return (
    <span className={styles.delta} data-direction={Math.sign(value)}>
      {value > 0 ? '+' : ''}
      {value}점
    </span>
  );
}

export function GrowthChart({ attempts }: GrowthChartProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // 모바일에서는 막대가 화면 아래에 있어 스크롤하기 전에 재생되지 않도록 한다.
  const barsRef = useRef<HTMLUListElement>(null);
  const hasSeenBars = useInView(barsRef, { once: true, amount: 0.2 });
  // 선택했던 기록을 지우면 남은 기록 중 가장 최근 응시를 보여 준다.
  const index = Math.max(
    0,
    attempts.findIndex(({ id }) => id === selectedId),
  );
  const current = attempts[index];
  if (!current) return null;
  const { scores } = current;
  const previous = attempts
    .slice(index + 1)
    .find(({ rubricVersion }) => rubricVersion === current.rubricVersion);
  const mean = average(scores);
  const ordered = [...SKILLS].sort((a, b) => scores[b] - scores[a]);
  const best = ordered[0];
  const lowest = ordered[ordered.length - 1];
  const gainCount = previous
    ? SKILLS.filter((skill) => scores[skill] > previous.scores[skill]).length
    : 0;

  return (
    <section className={styles.report} aria-labelledby="growth-title">
      <div className={styles.header}>
        <h2 id="growth-title" className="title-page max-md:title-dialog">
          AI 역량 분석
        </h2>
        <label className={styles.picker}>
          <Icon icon={IconCalendar} size={17} />
          <select
            aria-label="분석할 응시 선택"
            value={current.id}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {attempts.map((attempt) => (
              <option key={attempt.id} value={attempt.id}>
                {attempt.date} · {attempt.title}
              </option>
            ))}
          </select>
          <Icon icon={IconChevronDown} size={16} />
        </label>
        <Link className={styles.reportLink} href={`/reports/${current.id}`}>
          리포트 보기 <Icon icon={IconArrowUpRight} size={17} />
        </Link>
      </div>

      <div className={styles.columns}>
        <div className={styles.balance}>
          <h3>6개 역량 평균</h3>
          <div className={styles.score}>
            <strong>{mean.toFixed(1)}</strong>
            <span> / 100</span>
            {previous && (
              <span className={styles.pill}>
                <span className="visually-hidden">직전 응시 대비 </span>
                <Change
                  value={Number((mean - average(previous.scores)).toFixed(1))}
                />
              </span>
            )}
          </div>
          <ResultRadar key={current.id} scores={scores} />
        </div>

        <div className={styles.analysis} data-compare={Boolean(previous)}>
          <div className={styles.legend}>
            <h3 className="title-section">역량별 점수</h3>
            <div>
              {previous && (
                <span title={previous.title}>
                  <i className={styles.previousKey} />
                  직전 {previous.date}
                </span>
              )}
              <span>
                <i className={styles.currentKey} />
                이번 {current.date}
              </span>
            </div>
          </div>
          <div className={styles.axis} aria-hidden="true">
            <span>역량</span>
            <div className={styles.scale}>
              {TICKS.map((score) => (
                <span
                  key={score}
                  style={{ left: score + '%' }}
                  data-reference={score === REFERENCE_SCORE}
                >
                  {score}
                </span>
              ))}
            </div>
            {previous && <span>직전</span>}
            <span>{previous ? '이번' : '점수'}</span>
            {previous && <span>변화</span>}
          </div>
          <ul
            ref={barsRef}
            data-visible={hasSeenBars}
            aria-label="역량별 점수 비교"
          >
            {SKILLS.map((skill, index) => {
              const score = scores[skill];
              const before = previous?.scores[skill];
              return (
                <li key={skill} className={styles.row}>
                  <strong>{skill}</strong>
                  <div className={styles.track} aria-hidden="true">
                    <div
                      key={current.id}
                      className={styles.bar}
                      style={{
                        width: score + '%',
                        animationDelay: `${index * 55}ms`,
                      }}
                    />
                    {TICKS.slice(1, -1).map((tick) => (
                      <i
                        key={tick}
                        className={styles.tick}
                        style={{ left: tick + '%' }}
                        data-reference={tick === REFERENCE_SCORE}
                      />
                    ))}
                    {before !== undefined && (
                      <i
                        className={styles.marker}
                        style={{ left: before + '%' }}
                      />
                    )}
                  </div>
                  {before !== undefined && (
                    <span className={styles.before}>
                      <span>직전 </span>
                      {before}
                      <span className="visually-hidden">점</span>
                    </span>
                  )}
                  <b>
                    <span className="visually-hidden">이번 </span>
                    {score}
                    <span className="visually-hidden">점</span>
                  </b>
                  {before !== undefined && (
                    <>
                      <span className="visually-hidden">변화 </span>
                      <Change value={score - before} />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <div className={styles.summary} aria-live="polite">
            {scores[best] === scores[lowest] ? (
              <span>여섯 역량이 모두 {scores[best]}점이에요.</span>
            ) : (
              <>
                <span>
                  <Icon icon={IconTrophy} size={17} />
                  강점{' '}
                  <strong>
                    {best} {scores[best]}점
                  </strong>
                </span>
                <span>
                  <Icon icon={IconTargetArrow} size={17} />
                  보완할 역량{' '}
                  <strong>
                    {lowest} {scores[lowest]}점
                  </strong>
                </span>
              </>
            )}
            {previous && (
              <span className={styles.gains}>{gainCount}개 역량 상승</span>
            )}
          </div>
        </div>
      </div>
      <p className={styles.note}>
        <Icon icon={IconInfoCircle} size={16} />
        <span>
          {previous
            ? `같은 채점 기준으로 평가한 직전 응시(“${previous.title}”)와 비교했어요. 문제에 따라 점수가 달라질 수 있어요.`
            : '같은 채점 기준의 이전 응시가 없어 이번 점수만 표시했어요.'}{' '}
          {REFERENCE_SCORE}점은 비교용 기준선이에요.
        </span>
      </p>
    </section>
  );
}
