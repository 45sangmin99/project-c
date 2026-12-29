import { ChartNoAxesCombined, History, Sparkles } from 'lucide-react';

import { SkillTriangle } from '../../report/skill-triangle';
import {
  axes,
  type TriangleScores as SkillScores,
} from '../../report/triangle-scores';
import styles from './submission.module.css';

interface ReportProps {
  readonly scores: SkillScores;
  readonly ranking?: {
    readonly overall: number;
    readonly average: SkillScores;
    readonly participants: number;
    readonly skills: Readonly<Record<(typeof axes)[number], number>>;
  };

  readonly feedback: Record<(typeof axes)[number], string>;
  readonly progress?: {
    points: { label: string; score: number }[];
    summary: string;
    next: string;
  };
}

export function CoachingReport({
  scores,
  ranking,
  feedback,
  progress,
}: ReportProps) {
  const focus = axes.reduce((a, b) => (scores[a] <= scores[b] ? a : b));
  return (
    <section className={styles.analysis} aria-label="이번 문제의 역량 분석">
      <div className={styles.radar}>
        <header className={styles.rankHeading}>
          <h2>
            <ChartNoAxesCombined size={21} aria-hidden />
            역량 분석
          </h2>
          {ranking && (
            <div className={styles.overallRank}>
              <span>종합 순위</span>
              <strong>{ranking.overall.toLocaleString('ko-KR')}</strong>
              <span> / {ranking.participants.toLocaleString('ko-KR')}</span>
            </div>
          )}
        </header>

        <div>
          <SkillTriangle scores={scores} users={ranking?.average} />
          {ranking && (
            <dl
              className={styles.skillRanks}
              aria-label="같은 문제 응시자 중 역량별 순위"
            >
              {axes.map((axis) => (
                <div key={axis}>
                  <dt>{axis}</dt>
                  <dd>
                    {ranking.skills[axis].toLocaleString('ko-KR')}
                    <span>
                      {' '}
                      / {ranking.participants.toLocaleString('ko-KR')}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      <div className={styles.coach} aria-live="polite">
        <h2>
          <Sparkles size={21} aria-hidden />
          보완할 점
        </h2>

        <div className={styles.observation}>
          <h3>
            {focus}
            <b>{scores[focus]}점</b>
          </h3>
          <p>{feedback[focus]}</p>
        </div>
      </div>
      {progress && (
        <div className={styles.progress}>
          <div className={styles.trend}>
            <h2>
              <History size={21} aria-hidden />
              재응시 기록
            </h2>
            <p className={styles.metric}>인지 점수</p>
            <Trend points={progress.points} />
          </div>
          <div className={styles.reflection}>
            <h3>{progress.summary}</h3>

            <p>{progress.next}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Trend({ points }: { points: { label: string; score: number }[] }) {
  const max = Math.max(
    40,
    Math.ceil(Math.max(...points.map((p) => p.score)) / 10) * 10,
  );
  const y = (score: number) => 152 - (score / max) * 124;
  const data = points.map((p, i) => ({
    ...p,
    x: points.length === 1 ? 160 : 46 + (i * 228) / (points.length - 1),
    y: y(p.score),
  }));
  return (
    <svg
      role="img"
      aria-label={points.map((p) => p.label + ' ' + p.score + '점').join(', ')}
      viewBox="0 0 320 194"
    >
      {[0, max / 2, max].map((t) => (
        <g key={t}>
          <line
            x1="36"
            x2="297"
            y1={y(t)}
            y2={y(t)}
            stroke="var(--line)"
            strokeDasharray={t ? '4 4' : undefined}
          />
          <text
            x="27"
            y={y(t) + 4}
            textAnchor="end"
            fill="var(--muted)"
            fontSize="11"
          >
            {t}
          </text>
        </g>
      ))}
      {points.length > 1 && (
        <polygon
          points={
            '46,152 ' + data.map((p) => p.x + ',' + p.y).join(' ') + ' 274,152'
          }
          fill="#087963"
          opacity=".06"
        />
      )}
      <polyline
        points={data.map((p) => p.x + ',' + p.y).join(' ')}
        fill="none"
        stroke="#087963"
        strokeWidth="2.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {data.map(({ x, y, score, label }, i) => (
        <g
          key={label + i}
          textAnchor="middle"
          fill={i === data.length - 1 ? '#087963' : 'var(--muted)'}
        >
          <circle cx={x} cy={y} r="4.5" stroke="white" strokeWidth="2" />
          <text x={x} y={y - 13} fontSize="15" fontWeight="700">
            {score}점
          </text>
          <text x={x} y="178" fontSize="13" fontWeight="600">
            {label}
          </text>
        </g>
      ))}
    </svg>
  );
}
