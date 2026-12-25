import { changeWeight, SKILLS, type SkillWeights } from '../report/skills';
import { HelperText, Panel, PanelHeading } from '../ui/layout';
import styles from './weight-sliders.module.css';

interface WeightSlidersProps {
  readonly weights: SkillWeights;
  readonly onChange: (weights: SkillWeights) => void;
}

/** 하나를 바꾸면 합계가 100%가 되도록 나머지를 맞춘다. */
export function WeightSliders({ weights, onChange }: WeightSlidersProps) {
  return (
    <Panel>
      <PanelHeading
        title="평가 비중"
        aside={<span className="text-caption">합계 100%</span>}
      />
      <div className={styles.weights}>
        {SKILLS.map((skill) => (
          <label key={skill}>
            {skill}
            <input
              type="range"
              min={0}
              max={100}
              value={weights[skill]}
              onChange={(event) =>
                onChange(
                  changeWeight(weights, skill, event.target.valueAsNumber),
                )
              }
            />
            <output>{weights[skill]}%</output>
          </label>
        ))}
      </div>
      <HelperText>
        비중을 바꾸면 총점만 다시 계산합니다. 역량별 점수는 그대로입니다.
      </HelperText>
    </Panel>
  );
}
