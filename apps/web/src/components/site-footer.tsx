'use client';

import { usePathname } from 'next/navigation';
import styles from './site-footer.module.css';

export function SiteFooter() {
  const isLanding = usePathname() === '/';
  return (
    <footer className={styles.footer}>
      <div className={`container text-caption ${styles.content}`}>
        <strong>{isLanding ? 'Sphinx' : 'AI 백준'}</strong>
        <p>요구사항을 알아내는 것부터 평가하는 AI 코딩 연습장</p>
      </div>
    </footer>
  );
}
