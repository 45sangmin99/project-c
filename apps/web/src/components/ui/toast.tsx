'use client';

import { IconCircleCheck, IconInfoCircle } from '@tabler/icons-react';
import { useEffect } from 'react';
import { Icon } from './icon';
import styles from './toast.module.css';

const VISIBLE_MS = 2700;

export interface ToastMessage {
  readonly text: string;
  readonly tone: 'success' | 'info';
}

interface ToastProps {
  /** 보여 줄 문구가 없으면 null이다. */
  readonly message: ToastMessage | null;
  readonly onHide: () => void;
}

/** 화면 읽기 프로그램이 새 문구를 알아차리도록 바깥 요소는 항상 남겨 둔다. */
export function Toast({ message, onHide }: ToastProps) {
  useEffect(() => {
    if (!message) {
      return;
    }
    const timer = setTimeout(onHide, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [message, onHide]);

  return (
    <div className={styles.region} role="status">
      {message && (
        <p className={styles.toast}>
          <Icon
            icon={message.tone === 'success' ? IconCircleCheck : IconInfoCircle}
            size={19}
          />
          {message.text}
        </p>
      )}
    </div>
  );
}
