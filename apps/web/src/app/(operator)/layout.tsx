import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { sampleGraderAccount } from '../sample-account';

interface OperatorLayoutProps {
  readonly children: ReactNode;
}

export default function OperatorLayout({ children }: OperatorLayoutProps) {
  return (
    <>
      <SiteHeader area="operator" account={sampleGraderAccount} alerts={[]} />
      {children}
      <SiteFooter />
    </>
  );
}
