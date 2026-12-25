import type { Icon as TablerIcon } from '@tabler/icons-react';
import { joinClassNames } from '@/lib/class-names';
import styles from './chip.module.css';
import { Icon } from './icon';

export type ChipTone = 'neutral' | 'active' | 'done' | 'warning' | 'failed';

interface ChipProps {
  readonly icon: TablerIcon;
  readonly tone?: ChipTone;
  readonly children: string;
}

/** 색만으로 뜻을 나타내지 않도록 아이콘과 글자를 항상 함께 쓴다. */
export function Chip({ icon, tone = 'neutral', children }: ChipProps) {
  return (
    <span className={joinClassNames(styles.chip, styles[tone])}>
      <Icon icon={icon} size={15} />
      {children}
    </span>
  );
}
