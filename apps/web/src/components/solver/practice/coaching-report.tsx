import type { ReactNode } from 'react';
import {
  ChartNoAxesCombined,
  Focus,
  Lightbulb,
  Sparkles,
  TrendingUp,
  ListChecks,
} from 'lucide-react';
import {
  scoreExtremes,
  SKILL_GUIDES,
  type WorkspaceFeedback,
} from '@project-c/contracts';
import { ResultRadar } from '../../report/result-radar';
import type { SkillScores } from '../../report/skills';
import styles from './submission.module.css';

interface ReportProps {
  readonly scores?: SkillScores;
  readonly demo?: boolean;
  readonly feedback?: WorkspaceFeedback;
  readonly emptyChart?: ReactNode;
  readonly heading?: ReactNode;
  readonly tools?: ReactNode;
  readonly children?: ReactNode;
}

function reference(id: string) {
  return id === 'grade' ? '채점 근거' : '프롬프트 ' + id.slice(1);
}

export function CoachingReport({
  scores,
  demo,
  feedback,
  emptyChart,
  heading,
  tools,
  children,
}: ReportProps) {
  const target = scores && scoreExtremes(scores);
  const skill =
    target && scores && scores[target.strength] !== scores[target.improvement]
      ? target.improvement
      : null;
  const guide = skill && SKILL_GUIDES[skill];
  return (
    <section className={styles.analysis} aria-label="이번 문제의 역량 분석">
      <div className={styles.radar}>
        <h2>
          <ChartNoAxesCombined size={21} aria-hidden />
          역량 분석
          {demo && <span className={styles.sampleBadge}>예시 점수</span>}
        </h2>
        {demo && (
          <p className={styles.sampleNote}>
            새로고침할 때마다 점수가 임의로 바뀌어요. 실제 성적에는 반영되지
            않아요.
          </p>
        )}
        {scores ? (
          <ResultRadar scores={scores} showReference={false} />
        ) : (
          emptyChart
        )}
      </div>
      <div className={styles.coach} aria-live="polite">
        <h2>
          <Sparkles size={21} aria-hidden />
          {heading ?? 'RAON 피드백'}
        </h2>
        {feedback && scores ? (
          <>
            <div className={styles.highlight}>
              <h3>
                <span>
                  <TrendingUp size={15} aria-hidden />
                  강점
                </span>
                {feedback.strength.skill}{' '}
                <b>{scores[feedback.strength.skill]}점</b>
                <small>{reference(feedback.strength.source)}</small>
              </h3>
              {feedback.strength.quote && (
                <blockquote>&quot;{feedback.strength.quote}&quot;</blockquote>
              )}
              <p>{feedback.strength.reason}</p>
              <p>
                <strong>다음에도 유지할 점</strong> {feedback.strength.repeat}
              </p>
            </div>
            <div className={styles.improve}>
              <h3>
                <span>
                  <Focus size={15} aria-hidden />
                  보완할 점
                </span>
                {feedback.improvement.skill}{' '}
                <b>{scores[feedback.improvement.skill]}점</b>
                <small>{reference(feedback.improvement.source)}</small>
              </h3>
              {feedback.improvement.quote && (
                <blockquote>
                  &quot;{feedback.improvement.quote}&quot;
                </blockquote>
              )}
              <p>{feedback.improvement.reason}</p>
              <p>
                <strong>먼저 바꿀 점</strong> {feedback.improvement.action}
              </p>
            </div>
          </>
        ) : (
          children
        )}
      </div>
      {tools}
      {guide && (
        <div className={styles.practice}>
          <div className={styles.example}>
            <h3>고득점 풀이 예시 · {skill}</h3>
            <p>{feedback?.comparison ?? guide.example}</p>
            <small>
              풀이와 확인 기준은 연습용 예시예요. 실제 채점에는 반영되지 않아요.
            </small>
          </div>
          <div className={styles.tip}>
            <div>
              <strong>
                <Lightbulb size={18} aria-hidden />
                {feedback
                  ? skill === '이해도'
                    ? '역질문 답변 예시'
                    : '다음에 써볼 프롬프트'
                  : '다음 풀이에서 확인할 점'}
              </strong>
              <p>{feedback?.suggestion ?? guide.check}</p>
            </div>
          </div>
          {feedback && (
            <p className={styles.checkpoint}>
              <ListChecks size={20} aria-hidden />
              <strong>연습 후 확인</strong>
              <span>{feedback.check}</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
