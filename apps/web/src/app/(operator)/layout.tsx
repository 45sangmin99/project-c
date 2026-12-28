import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { requireAdmin } from '@/lib/server/require-admin';
import { sampleGraderAccount } from '../sample-account';

interface OperatorLayoutProps {
  readonly children: ReactNode;
}

export default async function OperatorLayout({
  children,
}: OperatorLayoutProps) {
  await requireAdmin('/operator/overview');
  return (
    <>
      <SiteHeader area="operator" account={sampleGraderAccount} alerts={[]} />
      {children}
      <SiteFooter />
    </>
  );
}
