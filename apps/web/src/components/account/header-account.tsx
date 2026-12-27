'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { SiteArea } from '../site-area';
import { ButtonLink } from '../ui/button';
import styles from './account.module.css';
import { AlertsMenu, type UserAlert } from './alerts-menu';
import { ProfileMenu } from './profile-menu';

export interface Account {
  readonly name: string;
  /** 이름 아래에 적는 한 줄. 예: 마친 응시 3회 */
  readonly note: string;
}

interface HeaderAccountProps {
  readonly area: SiteArea;
  /** 로그인하지 않았으면 null이다. */
  readonly account: Account | null;
  readonly alerts: readonly UserAlert[];
}

export function HeaderAccount({ area, account, alerts }: HeaderAccountProps) {
  const router = useRouter();
  const [hasUnread, setHasUnread] = useState(alerts.length > 0);

  if (!account) {
    return <ButtonLink href="/login">로그인</ButtonLink>;
  }
  return (
    <div className={styles.accounts}>
      <AlertsMenu
        alerts={alerts}
        hasUnread={hasUnread}
        onReadAll={() => setHasUnread(false)}
      />
      <ProfileMenu
        area={area}
        name={account.name}
        note={account.note}
        onSignOut={() => router.push('/login')}
      />
    </div>
  );
}
