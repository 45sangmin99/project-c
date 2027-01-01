'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  openConversation,
  resetConversation,
} from '../assistant/conversation-store';
import type { SiteArea } from '../site-area';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { Toast, type ToastMessage } from '../ui/toast';
import styles from './account.module.css';
import { AlertsMenu, type UserAlert } from './alerts-menu';
import { OPERATOR_LINK, ProfileMenu } from './profile-menu';
import { useAccountStatus } from './use-account-status';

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
  const status = useAccountStatus(area === 'personal');
  const [error, setError] = useState<ToastMessage | null>(null);
  const memberId =
    status && status !== 'unavailable' ? (status.user?.id ?? null) : undefined;

  useEffect(() => {
    // 다른 계정으로 바뀌면 앞 회원이 도우미와 나눈 대화를 지운다.
    if (memberId !== undefined) {
      openConversation(memberId);
    }
  }, [memberId]);

  async function signOut() {
    try {
      const result = await fetch('/api/auth/logout', { method: 'POST' });
      if (!result.ok) {
        throw new Error('로그아웃 실패');
      }
      resetConversation();
      window.location.replace('/login');
    } catch {
      setError({
        tone: 'info',
        text: '로그아웃하지 못했습니다. 다시 시도해 주세요.',
      });
    }
  }

  if (!status) {
    return null;
  }
  if (status === 'unavailable') {
    return <ButtonLink href="/login">로그인</ButtonLink>;
  }
  const demo = !status.isEnabled;
  const viewer = status.isGuest
    ? { name: '게스트', note: '둘러보기 전용' }
    : demo
      ? account
      : status.user && { name: status.user.name, note: 'Sphinx 계정' };
  if (!viewer) {
    return <ButtonLink href="/login">로그인</ButtonLink>;
  }
  const showOperator = status.isAdmin && area !== 'operator';
  return (
    <div className={styles.accounts}>
      {status.isGuest && (
        <ButtonLink href="/login" size="small">
          로그인
        </ButtonLink>
      )}
      {demo && (
        <AlertsMenu
          alerts={alerts}
          hasUnread={hasUnread}
          onReadAll={() => setHasUnread(false)}
        />
      )}
      {showOperator && (
        <ButtonLink
          href={OPERATOR_LINK.href}
          size="small"
          className={styles.operatorButton}
        >
          <Icon icon={OPERATOR_LINK.icon} size={16} />
          {OPERATOR_LINK.label}
        </ButtonLink>
      )}
      <ProfileMenu
        area={area}
        name={viewer.name}
        note={viewer.note}
        isGuest={status.isGuest}
        showConnections={!demo && !status.isGuest}
        showOperator={showOperator}
        onSignOut={demo ? () => router.push('/login') : signOut}
      />
      <Toast message={error} onHide={() => setError(null)} />
    </div>
  );
}
