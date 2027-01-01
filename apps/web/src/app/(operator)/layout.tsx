import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { requireAdmin } from '@/lib/server/require-admin';
import './operator.css';

interface OperatorLayoutProps {
  readonly children: ReactNode;
}

export default async function OperatorLayout({
  children,
}: OperatorLayoutProps) {
  const { isTest } = await requireAdmin('/operator/overview');
  return (
    <div className="operator-shell">
      <SiteHeader area="operator" account={null} alerts={[]} />
      {isTest && (
        <p role="status" className="container text-cell pt-4">
          테스트 관리자 · 회원과 기업, 문제 승인 내역은 공용 예시 데이터입니다.
        </p>
      )}
      {children}
      <SiteFooter />
    </div>
  );
}
