'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AREA_VIEWS, type SiteArea } from './site-area';
import styles from './site-header.module.css';

interface SiteNavProps {
  readonly area: SiteArea;
}

export function SiteNav({ area }: SiteNavProps) {
  const pathname = usePathname();
  return (
    <nav className={`label-nav ${styles.nav}`} aria-label="주요 메뉴">
      {AREA_VIEWS[area].menus.map(({ href, label, sections }) => {
        const isCurrent =
          pathname === href ||
          sections.some(
            (section) =>
              pathname === section || pathname.startsWith(`${section}/`),
          );
        return (
          <Link
            key={href}
            href={href}
            aria-current={isCurrent ? 'page' : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
