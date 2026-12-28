import type { FormAction } from '@/lib/form-action';
import { ProblemFeedback } from './problem-feedback';
import { ReportHeader } from './report-header';
import styles from './report.module.css';
import { ScoreRadar } from './score-radar';
import type { SkillScores } from './skills';
import {
  Takeaways,
  type ImprovementTakeaway,
  type Takeaway,
} from './takeaways';

interface PracticeResultProps {
  readonly tags: readonly string[];
  readonly scores: SkillScores;
  readonly strength: Takeaway;
  readonly improvement: ImprovementTakeaway;
  readonly feedbackAction: FormAction;
}

export function PracticeResult({
  tags,
  scores,
  strength,
  improvement,
  feedbackAction,
}: PracticeResultProps) {
  return (
    <>
      <ReportHeader title="내 연습 결과" tags={tags} />
      <div className={styles.columns}>
        <ScoreRadar scores={scores} improvement={improvement.skill} />
        <div className={styles.divided}>
          <Takeaways strength={strength} improvement={improvement} />
        </div>
      </div>
      <ProblemFeedback action={feedbackAction} />
    </>
  );
}
