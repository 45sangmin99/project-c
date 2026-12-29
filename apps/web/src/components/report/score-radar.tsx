import { ResultRadar } from './result-radar';
import { joinClassNames } from '@/lib/class-names';
import styles from './score-radar.module.css';
import { SKILLS, type Skill, type SkillScores } from './skills';

interface ScoreRadarProps {
  readonly scores: SkillScores;
  /** 개인 결과에서 “개선할 점”과 짝을 이루는 역량 */
  readonly improvement?: Skill;
  readonly selected?: Skill;
  /** 넣으면 역량을 눌러 근거를 고를 수 있다. */
  readonly onSelect?: (skill: Skill) => void;
}

export function ScoreRadar({
  scores,
  improvement,
  selected,
  onSelect,
}: ScoreRadarProps) {
  return (
    <div className={styles.radar}>
      <ResultRadar scores={scores} showReference={false} />
      <ul>
        {SKILLS.map((skill) => {
          const className = joinClassNames(
            styles.label,
            skill === improvement && styles.lowLabel,
          );
          const content = (
            <>
              {skill} <strong>{scores[skill]}</strong>
            </>
          );
          return (
            <li key={skill}>
              {onSelect ? (
                <button
                  type="button"
                  className={className}
                  aria-pressed={skill === selected}
                  onClick={() => onSelect(skill)}
                >
                  {content}
                </button>
              ) : (
                <span className={className}>{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
