import { exampleMe, exampleUsers } from '@/components/report/triangle-scores';
import { SkillTriangle } from '@/components/report/skill-triangle';
import styles from './practice-overview.module.css';

export function SkillOverview() {
  return (
    <section className={styles.skills}>
      <div className={styles.heading}>
        <h2>나의 AI 활용 역량</h2>
      </div>
      <SkillTriangle
        scores={exampleMe}
        users={exampleUsers}
        showScores={false}
      />
    </section>
  );
}
