import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { requireAdmin } from '@/lib/server/require-admin';

interface OperatorLayoutProps {
  readonly children: ReactNode;
}

export default async function OperatorLayout({
  children,
}: OperatorLayoutProps) {
  await requireAdmin('/operator/overview');
  return (
    <>
      <SiteHeader area="operator" account={null} alerts={[]} />
      {children}
      <SiteFooter />
    </>
  );
}
