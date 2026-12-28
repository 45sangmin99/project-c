import { IconBell } from '@tabler/icons-react';
import Link from 'next/link';
import { TextButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { Popover } from '../ui/popover';
import styles from './account.module.css';

export interface UserAlert {
  readonly id: string;
  /** 일어난 일. 예: 리포트가 나왔어요 */
  readonly title: string;
  readonly text: string;
  readonly href: string;
  readonly receivedAt: string;
}

interface AlertsMenuProps {
  readonly alerts: readonly UserAlert[];
  readonly hasUnread: boolean;
  readonly onReadAll: () => void;
}

export function AlertsMenu({ alerts, hasUnread, onReadAll }: AlertsMenuProps) {
  return (
    <Popover
      align="end"
      className={styles.alertsMenu}
      triggerClassName={styles.alertsTrigger}
      triggerLabel={hasUnread ? '알림, 읽지 않은 알림 있음' : '알림'}
      trigger={
        <>
          <Icon icon={IconBell} size={22} />
          {hasUnread && <span className={styles.dot} />}
        </>
      }
    >
      <div className={styles.alertsHeading}>
        알림
        {hasUnread && <TextButton onClick={onReadAll}>모두 읽음</TextButton>}
      </div>
      {alerts.length === 0 ? (
        <p className={styles.noAlerts}>새 알림이 없습니다.</p>
      ) : (
        alerts.map((alert) => (
          <Link key={alert.id} href={alert.href} className={styles.alert}>
            <strong>{alert.title}</strong>
            {alert.text}
            <small>{alert.receivedAt}</small>
          </Link>
        ))
      )}
    </Popover>
  );
}
