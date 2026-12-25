import Link from 'next/link';
import styles from './site-header.module.css';
import { BrandMark } from './ui/brand-mark';
import { ButtonLink } from './ui/button';

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={`container ${styles.bar}`}>
        <Link href="/" className={`label-brand ${styles.brand}`}>
          <BrandMark />
          AI 백준
        </Link>
        <nav className={`label-nav ${styles.nav}`} aria-label="주요 메뉴">
          <Link href="/#problems">문제</Link>
          <Link href="/#process">진행 방식</Link>
        </nav>
        <ButtonLink href="/login">로그인</ButtonLink>
      </div>
    </header>
  );
}
