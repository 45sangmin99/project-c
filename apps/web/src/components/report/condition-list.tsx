import {
  IconAlertTriangle,
  IconCircleCheck,
  IconMessageCircle,
  IconSearch,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { Chip, type ChipTone } from '../ui/chip';
import { Icon } from '../ui/icon';
import { Panel, PanelHeading } from '../ui/layout';
import styles from './condition-list.module.css';

export type ConditionResult = 'asked' | 'discovered' | 'missed';

interface ConditionResultView {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: TablerIcon;
  readonly chipIcon: TablerIcon;
}

const VIEWS: Readonly<Record<ConditionResult, ConditionResultView>> = {
  asked: {
    label: '물어서 알아냄',
    tone: 'done',
    icon: IconCircleCheck,
    chipIcon: IconMessageCircle,
  },
  discovered: {
    label: '스스로 알아냄',
    tone: 'active',
    icon: IconSearch,
    chipIcon: IconSearch,
  },
  missed: {
    label: '놓침',
    tone: 'warning',
    icon: IconAlertTriangle,
    chipIcon: IconAlertTriangle,
  },
};

export interface HiddenCondition {
  readonly id: string;
  readonly text: string;
  readonly result: ConditionResult;
  /** 어떻게 알아냈는지, 놓쳤다면 무엇을 물으면 알 수 있었는지 */
  readonly explanation: string;
}

interface ConditionListProps {
  readonly conditions: readonly HiddenCondition[];
}

/** 응시를 마친 뒤의 리포트에서만 쓴다. */
export function ConditionList({ conditions }: ConditionListProps) {
  return (
    <Panel>
      <PanelHeading title="고객의 숨은 조건" />
      <ul className={styles.conditions}>
        {conditions.map((condition) => {
          const { label, tone, icon, chipIcon } = VIEWS[condition.result];
          return (
            <li key={condition.id} className={styles[condition.result]}>
              <Icon icon={icon} size={19} />
              <span>
                <strong>{condition.text}</strong>
                <small>{condition.explanation}</small>
              </span>
              <Chip icon={chipIcon} tone={tone}>
                {label}
              </Chip>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
