import type { Coach } from '@project-c/contracts';
import { IconArrowRight } from '@tabler/icons-react';
import { PracticeLink } from '@/components/solver/practice/practice-links';
import styles from './coach-goal.module.css';

type Outcome = NonNullable<Coach['last']>['outcome'];
const OUTCOMES: Readonly<Record<Outcome, string>> = {
  achieved: '지난 목표를 해냈어요',
  kept: '이번 목표를 한 번 더 해 봐요',
  changed: '두 번 해 봤으니 목표를 바꿨어요',
};

interface CoachGoalProps {
  readonly coach: Coach;
}

/** 평가를 보고 코치가 정한 이번 목표와 지난 목표의 결과 */
export function CoachGoal({
  coach: { goal, axis, fact, problem, action, isWaiting, last },
}: CoachGoalProps) {
  return (
    <section className={styles.coach} aria-label="연습 코치">
      {last && (
        <div className={styles.last}>
          <strong>{OUTCOMES[last.outcome]}</strong>
          {last.outcome !== 'kept' && <p>{last.goal}</p>}
          {last.evidence && <p>평가: {last.evidence}</p>}
          {last.from !== last.to && (
            <p>
              점수 {last.from} → {last.to}
              {!last.isSameProblem && ' (다른 문제라 참고만 하세요)'}
            </p>
          )}
        </div>
      )}
      <p className={styles.label}>
        이번 목표 <span aria-hidden="true">·</span> {axis}
      </p>
      <h3>{goal}</h3>
      <p>{fact}</p>
      <PracticeLink href={action.href} prefetch={false}>
        <span>
          {isWaiting ? (
            '제출한 뒤 질문에 답하면 목표를 해냈는지 확인해 드려요.'
          ) : (
            <>
              <strong>{problem.title}</strong>
              {problem.reason}
            </>
          )}
        </span>
        <span className={styles.action}>
          {action.label}
          <IconArrowRight size={17} aria-hidden="true" />
        </span>
      </PracticeLink>
    </section>
  );
}
