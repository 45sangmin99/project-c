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

/** 넓은 화면에서는 헤더의 버튼으로, 좁은 화면에서는 이 메뉴 안의 링크로 보여 준다. */
export const OPERATOR_LINK: ProfileLink = {
  href: '/operator',
  label: '관리자 페이지',
  icon: IconSettings,
};

interface ProfileMenuProps {
  readonly area?: SiteArea;
  readonly name: string;
  /** 이름 아래에 적는 한 줄. 예: 마친 응시 3회 */
  readonly note: string;
  readonly isGuest?: boolean;
  readonly showConnections?: boolean;
  /** 관리자 페이지로 가는 링크를 넣을지 */
  readonly showOperator?: boolean;
  readonly onSignOut: () => void;
}

export function ProfileMenu({
  area = 'personal',
  name,
  note,
  isGuest = false,
  showConnections = false,
  showOperator = false,
  onSignOut,
}: ProfileMenuProps) {
  const pathname = usePathname();
  const profileLinks: readonly ProfileLink[] = isGuest
    ? []
    : [
        ...(showOperator ? [OPERATOR_LINK] : []),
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
          className={joinClassNames(
            popoverStyles.item,
            href === OPERATOR_LINK.href && styles.operatorItem,
          )}
          aria-current={current?.href === href ? 'page' : undefined}
        >
          <Icon icon={icon} />
          {label}
          {current?.href === href && <Icon icon={IconCheck} size={16} />}
        </Link>
      ))}
      <button type="button" className={popoverStyles.item} onClick={onSignOut}>
        <Icon icon={IconLogout} />
        {isGuest ? '게스트 종료' : '로그아웃'}
      </button>
    </Popover>
  );
}
