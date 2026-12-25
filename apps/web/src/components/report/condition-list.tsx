import {
  IconAlertTriangle,
  IconMessageCircle,
  IconSearch,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from '../ui/icon';

export type ConditionResult = 'asked' | 'discovered' | 'missed';

interface ConditionGroup {
  readonly result: ConditionResult;
  readonly label: string;
  readonly icon: TablerIcon;
  readonly iconClassName: string;
}

const GROUPS: readonly ConditionGroup[] = [
  {
    result: 'asked',
    label: '물어서 알아낸 조건',
    icon: IconMessageCircle,
    iconClassName: 'text-pass-ink',
  },
  {
    result: 'discovered',
    label: '스스로 알아낸 조건',
    icon: IconSearch,
    iconClassName: 'text-blue',
  },
  {
    result: 'missed',
    label: '놓친 조건',
    icon: IconAlertTriangle,
    iconClassName: 'text-retry-ink',
  },
];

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
    <div className="divide-y divide-line-row">
      {GROUPS.map(({ result, label, icon, iconClassName }) => {
        const matches = conditions.filter(
          (condition) => condition.result === result,
        );
        return (
          matches.length > 0 && (
            <div
              key={result}
              className={joinClassNames(
                'grid grid-cols-[220px_minmax(0,1fr)] gap-x-5 gap-y-2 px-4 py-5 max-md:grid-cols-1',
                result === 'missed' && 'rounded-control bg-retry-bg',
              )}
            >
              <h3 className="label-field flex min-h-6 items-center gap-2 self-start">
                <Icon icon={icon} className={iconClassName} />
                {label} {matches.length}개
              </h3>
              <ul className="grid gap-[18px]">
                {matches.map(({ id, text, explanation }) => (
                  <li key={id}>
                    <strong className="block text-[1rem] font-semibold text-ink">
                      {text}
                    </strong>
                    <p className="text-chat mt-[3px]">{explanation}</p>
                  </li>
                ))}
              </ul>
            </div>
          )
        );
      })}
    </div>
  );
}
