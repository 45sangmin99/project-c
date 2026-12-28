'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import type { SiteArea } from '../site-area';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { Toast, type ToastMessage } from '../ui/toast';
import styles from './account.module.css';
import { AlertsMenu, type UserAlert } from './alerts-menu';
import { OPERATOR_LINK, ProfileMenu } from './profile-menu';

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

const statusSchema = z.object({
  /** false면 로그인을 켜지 않은 서버다. 예시 계정을 보여 준다. */
  isEnabled: z.boolean(),
  user: z.object({ name: z.string() }).nullable(),
  isAdmin: z.boolean(),
});

export function HeaderAccount({ area, account, alerts }: HeaderAccountProps) {
  const router = useRouter();
  const [hasUnread, setHasUnread] = useState(alerts.length > 0);
  const [status, setStatus] = useState<
    z.infer<typeof statusSchema> | null | 'unavailable'
  >(null);
  const [error, setError] = useState<ToastMessage | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/auth/status', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error('계정 확인 실패');
        }
        setStatus(statusSchema.parse(await response.json()));
      } catch {
        if (!controller.signal.aborted) {
          setStatus('unavailable');
        }
      }
    }
    function checkStatus() {
      void refresh();
    }
    checkStatus();
    window.addEventListener('focus', checkStatus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', checkStatus);
    };
  }, []);
  async function signOut() {
    try {
      const result = await fetch('/api/auth/logout', { method: 'POST' });
      if (!result.ok) {
        throw new Error('로그아웃 실패');
      }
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
  const viewer = demo
    ? account
    : status.user && { name: status.user.name, note: 'Sphinx 계정' };
  if (!viewer) {
    return <ButtonLink href="/login">로그인</ButtonLink>;
  }
  const showOperator = status.isAdmin && area !== 'operator';
  return (
    <div className={styles.accounts}>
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
        showConnections={!demo}
        showOperator={showOperator}
        onSignOut={demo ? () => router.push('/login') : signOut}
      />
      <Toast message={error} onHide={() => setError(null)} />
    </div>
  );
}
