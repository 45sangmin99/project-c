import { IconChevronRight } from '@tabler/icons-react';
import Link from 'next/link';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Panel } from '../ui/layout';
import styles from './account.module.css';

interface ProfileCardProps {
  readonly name: string;
  readonly completedCount: number;
  readonly pausedCount: number;
}

export function ProfileCard({
  name,
  completedCount,
  pausedCount,
}: ProfileCardProps) {
  return (
    <Panel className={styles.card}>
      <Avatar name={name} size={58} />
      <div>
        <h2 className="title-section">{name}</h2>
        <p>
          마친 응시 {completedCount}회 · 이어 할 응시 {pausedCount}회
        </p>
      </div>
      <Link href="/activity/growth">
        성장 이력
        <Icon icon={IconChevronRight} size={17} />
      </Link>
    </Panel>
  );
}
