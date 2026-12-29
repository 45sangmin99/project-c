import type { AttemptIssue, AttemptIssueType } from '@project-c/contracts';
import {
  IconAppWindow,
  IconCircleCheck,
  IconDeviceMobileOff,
  IconDevicesPlus,
  IconDoorExit,
  IconUserOff,
  IconVideoOff,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { AttemptStatus } from '../../attempt/attempt-status';
import { Chip, type ChipTone } from '../../ui/chip';
import { type BoardRow, describeSince } from './board-rows';

/** 끊긴 것은 의심이 아니므로 눈에 띄지 않게 둔다. */
const ISSUES: Readonly<
  Record<
    AttemptIssueType,
    {
      readonly label: string;
      readonly icon: TablerIcon;
      readonly tone: ChipTone;
    }
  >
> = {
  'computer-lost': {
    label: '화면·웹캠 끊김',
    icon: IconVideoOff,
    tone: 'neutral',
  },
  'phone-lost': {
    label: '휴대폰 끊김',
    icon: IconDeviceMobileOff,
    tone: 'neutral',
  },
  'phone-camera-off': {
    label: '휴대폰 카메라 꺼짐',
    icon: IconDeviceMobileOff,
    tone: 'neutral',
  },
  'monitor-added': {
    label: '모니터 추가',
    icon: IconDevicesPlus,
    tone: 'warning',
  },
  'window-left': {
    label: '작업 화면 벗어남',
    icon: IconAppWindow,
    tone: 'warning',
  },
  'no-face': { label: '얼굴 안 보임', icon: IconUserOff, tone: 'warning' },
};

interface IssuesProps {
  readonly issues: readonly AttemptIssue[];
  readonly nowMs: number;
}

/** 지금 이어지고 있는 문제 */
export function Issues({ issues, nowMs }: IssuesProps) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {issues.map((issue) => {
        const { label, icon, tone } = ISSUES[issue.type];
        const since = describeSince(issue, nowMs);
        return (
          <Chip key={issue.type} icon={icon} tone={tone}>
            {since === null ? label : `${label} ${since}`}
          </Chip>
        );
      })}
    </span>
  );
}

export function AttemptState({ applicant, attempt }: BoardRow) {
  switch (attempt?.state) {
    case undefined:
      return <AttemptStatus state={applicant.state} />;
    case 'preparing':
    case 'in-progress':
      return <AttemptStatus state={attempt.state} />;
    case 'left':
      return (
        <Chip icon={IconDoorExit} tone="warning">
          끝내지 않고 나감
        </Chip>
      );
    case 'ended':
      return (
        <Chip icon={IconCircleCheck} tone="done">
          응시 끝남
        </Chip>
      );
    default:
      throw new Error('처리하지 않은 상태');
  }
}
