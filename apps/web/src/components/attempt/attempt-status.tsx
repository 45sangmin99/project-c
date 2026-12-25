import {
  IconAlertTriangle,
  IconCircleCheck,
  IconClock,
  IconListCheck,
  IconLock,
  IconMessageCircle,
  IconMinus,
  IconStopwatch,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { Chip, type ChipTone } from '../ui/chip';

export type AttemptState =
  | 'not-started'
  | 'preparing'
  | 'in-progress'
  | 'paused'
  | 'submitted'
  | 'answering'
  | 'grading'
  | 'completed'
  | 'grading-failed';

interface AttemptStateView {
  readonly label: string;
  readonly icon: TablerIcon;
  readonly tone: ChipTone;
}

const VIEWS: Readonly<Record<AttemptState, AttemptStateView>> = {
  'not-started': { label: '응시 전', icon: IconMinus, tone: 'neutral' },
  preparing: { label: '준비 중', icon: IconStopwatch, tone: 'neutral' },
  'in-progress': { label: '진행 중', icon: IconClock, tone: 'active' },
  paused: { label: '일시 중지', icon: IconMinus, tone: 'neutral' },
  submitted: { label: '제출됨', icon: IconLock, tone: 'neutral' },
  answering: { label: '질문 중', icon: IconMessageCircle, tone: 'active' },
  grading: { label: '채점 중', icon: IconListCheck, tone: 'active' },
  completed: { label: '완료', icon: IconCircleCheck, tone: 'done' },
  'grading-failed': {
    label: '채점 실패',
    icon: IconAlertTriangle,
    tone: 'failed',
  },
};

interface AttemptStatusProps {
  readonly state: AttemptState;
}

export function AttemptStatus({ state }: AttemptStatusProps) {
  const { label, icon, tone } = VIEWS[state];
  return (
    <Chip icon={icon} tone={tone}>
      {label}
    </Chip>
  );
}
