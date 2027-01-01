import Link from 'next/link';
import type { UserAlert } from './account/alerts-menu';
import { MemberOnly } from './account/guest-view';
import { HeaderAccount, type Account } from './account/header-account';
import { BrandLink } from './brand-link';
import type { SiteArea } from './site-area';
import styles from './site-header.module.css';
import { SiteNav } from './site-nav';

interface SiteHeaderProps {
  readonly area?: SiteArea;
  /** 로그인하지 않았으면 null이다. */
  readonly account: Account | null;
  readonly alerts: readonly UserAlert[];
}

export function SiteHeader({
  area = 'personal',
  account,
  alerts,
}: SiteHeaderProps) {
  return (
    <header className={styles.header} data-area={area}>
      <div className={`container ${styles.bar}`}>
        <BrandLink area={area} />
        <SiteNav area={area} />
        <div className={styles.actions}>
          {area === 'personal' && (
            <MemberOnly>
              <Link
                href="/company/hiring"
                className={`label-button ${styles.companyLink}`}
              >
                기업 서비스
              </Link>
            </MemberOnly>
          )}
          <HeaderAccount area={area} account={account} alerts={alerts} />
        </div>
      </div>
    </header>
  );
}
