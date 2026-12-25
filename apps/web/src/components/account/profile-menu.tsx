import { IconChevronDown, IconLogout } from '@tabler/icons-react';
import Link from 'next/link';
import { AREA_VIEWS, type SiteArea } from '../site-area';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Popover } from '../ui/popover';
import popoverStyles from '../ui/popover.module.css';
import styles from './account.module.css';

interface ProfileMenuProps {
  readonly area?: SiteArea;
  readonly name: string;
  /** 이름 아래에 적는 한 줄. 예: 마친 응시 3회 */
  readonly note: string;
  readonly onSignOut: () => void;
}

export function ProfileMenu({
  area = 'personal',
  name,
  note,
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
          <span className={styles.triggerName}>{name}</span>
          <Icon icon={IconChevronDown} size={16} />
        </>
      }
    >
      <div className={styles.user}>
        <Avatar name={name} size={38} />
        <span>
          <strong>{name}</strong>
          <small>{note}</small>
        </span>
      </div>
      {AREA_VIEWS[area].profileLinks.map(({ href, label, icon }) => (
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
