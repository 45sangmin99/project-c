import { IconEyeOff } from '@tabler/icons-react';
import type { FormAction } from '@/lib/form-action';
import { Button } from '../ui/button';
import { TextInput } from '../ui/fields';
import { ActionRow, Note, Panel, PanelHeading } from '../ui/layout';
import styles from './blind-grading.module.css';

export interface GradingCriterion {
  readonly id: string;
  readonly name: string;
  readonly maxPoints: number;
}

interface BlindGradingProps {
  /** 응시자의 이름 대신 제출물 번호를 보여 준다. */
  readonly submissionLabel: string;
  readonly graderLabel: string;
  readonly criteria: readonly GradingCriterion[];
  /** 항목의 id를 이름으로 하여 점수를 보낸다. */
  readonly action: FormAction;
}

export function BlindGrading({
  submissionLabel,
  graderLabel,
  criteria,
  action,
}: BlindGradingProps) {
  return (
    <Panel>
      <form action={action}>
        <PanelHeading
          title={submissionLabel}
          aside={<span className="text-caption">{graderLabel}</span>}
        />
        <div className={styles.criteria}>
          <Note icon={IconEyeOff}>
            다른 채점자와 AI의 점수는 모두 제출한 뒤에 볼 수 있습니다.
          </Note>
        </div>
        <div className={styles.criteria}>
          {criteria.map(({ id, name, maxPoints }) => (
            <label key={id}>
              {name}
              <TextInput
                type="number"
                name={id}
                min={0}
                max={maxPoints}
                required
              />
              / {maxPoints}
            </label>
          ))}
        </div>
        <ActionRow>
          <Button type="submit" variant="primary">
            채점 제출하기
          </Button>
        </ActionRow>
      </form>
    </Panel>
  );
}
