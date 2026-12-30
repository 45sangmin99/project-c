import { ChartNoAxesCombined, History, Sparkles } from 'lucide-react';

import type { practiceProjection } from '@project-c/contracts';
import type { z } from 'zod';
import Link from 'next/link';
import { SkillTriangle } from '../../report/skill-triangle';
import {
  axes,
  type TriangleScores as SkillScores,
} from '../../report/triangle-scores';
import styles from './submission.module.css';

const behavior = {
  기술: '예외 상황까지 테스트한 답안',
  의도: '다른 방법과 비교해 선택 이유를 밝힌 답안',
  인지: '조건에 따라 결과가 어떻게 달라지는지 설명한 답안',
};
interface ReportProps {
  readonly round?: number;
  readonly review?: { problemId: string } & (
    { attemptId: string } | { caseId: string }
  );
  readonly retryHref?: string;
  readonly scores: SkillScores;
  readonly ranking?: {
    readonly projection?: z.infer<typeof practiceProjection>;
    readonly overall: number;
    readonly retryGain?: SkillScores;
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
  round,
  scores,
  ranking,
  feedback,
  retryHref,
  review,
  progress,
}: ReportProps) {
  const focus = axes.reduce((a, b) => (scores[a] < scores[b] ? a : b));
  const projection = ranking?.projection;
  const gain = focus ? ranking?.retryGain?.[focus] : undefined;
  return (
    <section className={styles.analysis} aria-label="이번 문제의 역량 분석">
      <div className={styles.radar}>
        <header className={styles.rankHeading}>
          <h2>
            <ChartNoAxesCombined size={21} aria-hidden />
            {round ? round + '회차 역량 분석' : '역량 분석'}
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
          {projection && ranking ? (
            <>
              <p>
                {behavior[focus]}은 {focus} 점수가 평균{' '}
                <strong>{projection.gap}점</strong> 높았어요.
              </p>
              {projection.rank < ranking.overall ? (
                <p className="mt-2">
                  {focus} 점수가 {projection.points}점 오르면 지금보다{' '}
                  <strong>{ranking.overall - projection.rank}계단</strong> 높은
                  종합 <strong>{projection.rank}등</strong>이에요.
                </p>
              ) : projection.next && projection.next <= 100 - scores[focus] ? (
                <p className="mt-2">
                  {focus} 점수를 {projection.next}점 더 받으면 지금보다 순위가
                  올라가요.
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p>
                {focus === '인지' && scores.인지 === 0
                  ? '이번 답안에서는 코드가 어떻게 동작하는지 확인하기 어려웠어요.'
                  : feedback[focus]}
              </p>
              {gain !== undefined && gain > 0 && (
                <p className="mt-2">
                  이 문제를 다시 푼 분들은 두 번째에 {focus} 점수가 평균 {gain}
                  점 올랐어요.
                </p>
              )}
            </>
          )}
          {review && (
            <a
              href={
                '/problems/' +
                review.problemId +
                ('/review?' +
                  ('caseId' in review
                    ? 'case=' + review.caseId
                    : 'attempt=' + review.attemptId))
              }
              className="mt-4 mr-2 inline-flex items-center rounded-control bg-blue-hover px-4 py-2 text-sm font-semibold text-on-fill"
              onClick={() => {
                if (!('attemptId' in review)) return;
                try {
                  sessionStorage.setItem('review:' + review.attemptId, 'open');
                } catch {
                  /* 저장소 없이도 제출 기록을 연다. */
                }
              }}
            >
              리뷰 보기
            </a>
          )}
          {retryHref && (
            <Link
              className="mt-4 inline-flex items-center rounded-control bg-ink px-4 py-2 text-sm font-semibold text-on-fill hover:bg-blue-hover"
              href={retryHref}
              prefetch={false}
            >
              다시 풀기
            </Link>
          )}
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
