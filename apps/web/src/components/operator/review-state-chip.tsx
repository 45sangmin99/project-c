import type { AdminProblemSummary } from '@project-c/contracts';
import { IconCircleCheck, IconClock, IconRotate } from '@tabler/icons-react';
import { Chip } from '../ui/chip';

const VIEWS = {
  waiting: { icon: IconClock, tone: 'active', label: '승인 대기' },
  returned: { icon: IconRotate, tone: 'warning', label: '돌려보냄' },
  approved: { icon: IconCircleCheck, tone: 'done', label: '승인함' },
} as const;

interface ReviewStateChipProps {
  readonly state: AdminProblemSummary['state'];
}

export function ReviewStateChip({ state }: ReviewStateChipProps) {
  const { icon, tone, label } = VIEWS[state];
  return (
    <Chip icon={icon} tone={tone}>
      {label}
    </Chip>
  );
}
