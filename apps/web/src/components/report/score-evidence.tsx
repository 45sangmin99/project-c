import { Panel } from '../ui/layout';
import { createRecordHref } from './evidence-timeline';
import styles from './report.module.css';
import type { Skill } from './skills';

export interface SkillEvidence {
  /** 판단 한 줄 */
  readonly summary: string;
  /** 점수를 얻은 이유와 잃은 이유 */
  readonly explanation: string;
  readonly record: {
    readonly id: string;
    readonly time: string;
    readonly kind: string;
    /** 요약하지 않은 원래 기록 */
    readonly text: string;
  };
  /** 배점의 합은 100점이다. */
  readonly criteria: readonly {
    readonly name: string;
    readonly points: number;
    readonly maxPoints: number;
  }[];
}

interface ScoreEvidenceProps {
  readonly skill: Skill;
  /** 인용할 기록이 없어 판단할 수 없으면 null이다. */
  readonly evidence: SkillEvidence | null;
}

export function ScoreEvidence({ skill, evidence }: ScoreEvidenceProps) {
  const score = evidence?.criteria.reduce((sum, { points }) => sum + points, 0);
  return (
    <Panel className={styles.evidence} aria-live="polite">
      <div className={styles.evidenceHeading}>
        <h2 className="title-dialog">
          <span>{skill}</span>
          <span>{score === undefined ? '판단 불가' : `${score}점`}</span>
        </h2>
        채점 근거
      </div>
      {evidence ? (
        <>
          <h3 className="title-part">{evidence.summary}</h3>
          <a
            href={createRecordHref(evidence.record.id)}
            className={styles.quote}
          >
            <small>
              {evidence.record.time} · {evidence.record.kind}
            </small>
            {evidence.record.text}
          </a>
          <p>{evidence.explanation}</p>
          <ul className={styles.criteria}>
            {evidence.criteria.map(({ name, points, maxPoints }) => (
              <li key={name}>
                {name}
                <progress value={points} max={maxPoints} aria-hidden="true" />
                <strong>
                  {points} / {maxPoints}
                </strong>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>이 역량을 판단할 기록이 없습니다.</p>
      )}
    </Panel>
  );
}
