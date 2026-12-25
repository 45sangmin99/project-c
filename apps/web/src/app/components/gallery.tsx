'use client';

import { useCallback, useState } from 'react';
import { Toast, type ToastMessage } from '@/components/ui/toast';
import { AttemptDemos } from './attempt-demos';
import styles from './gallery.module.css';
import { ManagementDemos } from './management-demos';
import { MemberDemos } from './member-demos';
import { ReportDemos } from './report-demos';
import { UiDemos } from './ui-demos';

export function Gallery() {
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const hideMessage = useCallback(() => setMessage(null), []);

  function notify(text: string): void {
    setMessage({ text, tone: 'success' });
  }

  return (
    <main className={`container ${styles.page}`}>
      <h1 className="title-page">컴포넌트</h1>
      <p>
        디자인 시스템의 컴포넌트를 예시 값으로 모았습니다. 개발할 때만 열립니다.
      </p>
      <UiDemos notify={notify} />
      <AttemptDemos notify={notify} />
      <ReportDemos notify={notify} />
      <ManagementDemos notify={notify} />
      <MemberDemos notify={notify} />
      <Toast message={message} onHide={hideMessage} />
    </main>
  );
}
