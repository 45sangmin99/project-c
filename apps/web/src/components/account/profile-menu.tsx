'use client';

import {
  IconCheck,
  IconChevronDown,
  IconLogout,
  IconPlugConnected,
  IconSettings,
} from '@tabler/icons-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { joinClassNames } from '@/lib/class-names';
import {
  AREA_VIEWS,
  isSectionActive,
  type ProfileLink,
  type SiteArea,
} from '../site-area';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Popover } from '../ui/popover';
import popoverStyles from '../ui/popover.module.css';
import styles from './account.module.css';

const CONNECTIONS_LINK: ProfileLink = {
  href: '/connections',
  label: 'AI 도구 연결',
  icon: IconPlugConnected,
  sections: ['/connections'],
};

const OPERATOR_LINK: ProfileLink = {
  href: '/operator',
  label: '운영 화면',
  icon: IconSettings,
};

interface ProfileMenuProps {
  readonly area?: SiteArea;
  readonly name: string;
  /** 이름 아래에 적는 한 줄. 예: 마친 응시 3회 */
  readonly note: string;
  readonly showConnections?: boolean;
  /** 서비스 관리자면 운영 화면으로 가는 메뉴를 보인다. */
  readonly isAdmin?: boolean;
  readonly onSignOut: () => void;
}

export function ProfileMenu({
  area = 'personal',
  name,
  note,
  showConnections = false,
  isAdmin = false,
  onSignOut,
}: ProfileMenuProps) {
  const pathname = usePathname();
  const profileLinks = [
    ...(isAdmin && area !== 'operator' ? [OPERATOR_LINK] : []),
    ...(showConnections ? [CONNECTIONS_LINK] : []),
    ...AREA_VIEWS[area].profileLinks,
  ];
  const current = profileLinks.find(
    ({ sections }) => sections && isSectionActive(pathname, sections),
  );

  return (
    <Popover
      align="end"
      className={styles.profileMenu}
      triggerClassName={joinClassNames(
        styles.trigger,
        current && styles.current,
      )}
      triggerLabel={
        area === 'personal' ? `내 프로필, ${name}` : `내 계정: ${name}`
      }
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
      {profileLinks.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          className={popoverStyles.item}
          aria-current={current?.href === href ? 'page' : undefined}
        >
          <Icon icon={icon} />
          {label}
          {current?.href === href && <Icon icon={IconCheck} size={16} />}
        </Link>
      ))}
      <button type="button" className={popoverStyles.item} onClick={onSignOut}>
        <Icon icon={IconLogout} />
        로그아웃
      </button>
    </Popover>
  );
}
