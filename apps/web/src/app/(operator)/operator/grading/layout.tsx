import type { ReactNode } from 'react';
import { sampleGradings } from '@/app/sample-gradings';
import { GradingProvider } from '@/components/operator/grading-store';
import { requireAdmin } from '@/lib/server/require-admin';

interface GradingLayoutProps {
  readonly children: ReactNode;
}

export default async function GradingLayout({ children }: GradingLayoutProps) {
  await requireAdmin('/operator/grading');
  return (
    <GradingProvider initialEntries={sampleGradings}>
      {children}
    </GradingProvider>
  );
}
