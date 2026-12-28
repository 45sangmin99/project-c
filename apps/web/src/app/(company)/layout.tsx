import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { sampleCompanyAccount } from '../sample-account';

interface CompanyLayoutProps {
  readonly children: ReactNode;
}

export default function CompanyLayout({ children }: CompanyLayoutProps) {
  return (
    <>
      <SiteHeader area="company" account={sampleCompanyAccount} alerts={[]} />
      {children}
      <SiteFooter />
    </>
  );
}
