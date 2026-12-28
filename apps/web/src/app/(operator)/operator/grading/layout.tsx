import type { ReactNode } from 'react';
import { sampleGradings } from '@/app/sample-gradings';
import { GradingProvider } from '@/components/operator/grading-store';

interface GradingLayoutProps {
  readonly children: ReactNode;
}

export default function GradingLayout({ children }: GradingLayoutProps) {
  return (
    <GradingProvider initialEntries={sampleGradings}>
      {children}
    </GradingProvider>
  );
}
