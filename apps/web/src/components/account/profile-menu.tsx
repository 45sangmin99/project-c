import {
  IconChevronDown,
  IconEdit,
  IconHelpCircle,
  IconLogout,
  IconUser,
} from '@tabler/icons-react';
import Link from 'next/link';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Popover } from '../ui/popover';
import popoverStyles from '../ui/popover.module.css';
import styles from './account.module.css';

const LINKS = [
  { href: '/activity', label: '내 활동', icon: IconUser },
  { href: '/author', label: '문제 출제', icon: IconEdit },
  { href: '/guide', label: '이용 가이드', icon: IconHelpCircle },
];

interface ProfileMenuProps {
  readonly name: string;
  readonly completedCount: number;
  readonly onSignOut: () => void;
}

export function ProfileMenu({
  name,
  completedCount,
  onSignOut,
}: ProfileMenuProps) {
  return (
    <Popover
      align="end"
      className={styles.profileMenu}
      triggerClassName={styles.trigger}
      triggerLabel={`내 계정: ${name}`}
      trigger={
        <>
          <Avatar name={name} size={34} />
          {name}
          <Icon icon={IconChevronDown} size={16} />
        </>
      }
    >
      <div className={styles.user}>
        <Avatar name={name} size={38} />
        <span>
          <strong>{name}</strong>
          <small>마친 응시 {completedCount}회</small>
        </span>
      </div>
      {LINKS.map(({ href, label, icon }) => (
        <Link key={href} href={href} className={popoverStyles.item}>
          <Icon icon={icon} />
          {label}
        </Link>
      ))}
      <button type="button" className={popoverStyles.item} onClick={onSignOut}>
        <Icon icon={IconLogout} />
        로그아웃
      </button>
    </Popover>
  );
}
