import { joinClassNames } from '@/lib/class-names';
import styles from './report.module.css';
import type { Skill } from './skills';

export interface Takeaway {
  readonly skill: Skill;
  readonly score: number;
  /** 실제로 한 일이나 다음에 할 일 */
  readonly title: string;
  /** 기록에서 확인한 구체적인 사실 */
  readonly description: string;
}

export interface ImprovementTakeaway extends Takeaway {
  /** 다음에 그대로 따라 쓸 수 있는 문장 */
  readonly suggestion: string;
}

interface TakeawaysProps {
  readonly strength: Takeaway;
  readonly improvement: ImprovementTakeaway;
}

export function Takeaways({ strength, improvement }: TakeawaysProps) {
  return (
    <>
      <section className={styles.takeaway}>
        <p className={styles.takeawayLabel}>
          잘한 점 · {strength.skill} {strength.score}점
        </p>
        <h3 className="title-section">{strength.title}</h3>
        <p>{strength.description}</p>
      </section>
      <section className={joinClassNames(styles.takeaway, styles.improvement)}>
        <p className={styles.takeawayLabel}>
          개선할 점 · {improvement.skill} {improvement.score}점
        </p>
        <h3 className="title-section">{improvement.title}</h3>
        <p>{improvement.description}</p>
        <blockquote className={styles.quote}>
          <small>다음에는 이렇게 써 보세요</small>“{improvement.suggestion}”
        </blockquote>
      </section>
    </>
  );
}
