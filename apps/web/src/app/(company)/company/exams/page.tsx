import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AssessmentDashboard } from '@/components/company/assessment/dashboard';

export const metadata: Metadata = { title: '평가 관리' };

export default function CompanyExamsPage() {
  return (
    <Suspense
      fallback={
        <main className="container py-8">평가를 불러오는 중입니다.</main>
      }
    >
      <AssessmentDashboard />
    </Suspense>
  );
}
