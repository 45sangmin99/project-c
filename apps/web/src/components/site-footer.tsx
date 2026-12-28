'use client';

import { usePathname } from 'next/navigation';
import styles from './site-footer.module.css';

export function SiteFooter() {
  if (usePathname() === '/') {
    return null;
  }
  return (
    <footer className={styles.footer}>
      <div className={`container text-caption ${styles.content}`}>
        <strong>Sphinx</strong>
        <p>요구사항 파악부터 결과 검증까지 연습하는 AI 실무 문제집</p>
      </div>
    </footer>
  );
}
