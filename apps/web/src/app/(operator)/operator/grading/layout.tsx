import type { ReactNode } from 'react';
import { sampleGradings } from '@/app/sample-gradings';
import { GradingProvider } from '@/components/operator/grading-store';
import { Note } from '@/components/ui/layout';
import { requireAdmin } from '@/lib/server/require-admin';

interface GradingLayoutProps {
  readonly children: ReactNode;
}

export default async function GradingLayout({ children }: GradingLayoutProps) {
  await requireAdmin('/operator/grading');
  return (
    <GradingProvider initialEntries={sampleGradings}>
      <div className="container pt-6">
        <Note>
          예시 데이터로 만든 화면입니다. 입력한 점수는 저장되지 않습니다.
        </Note>
      </div>
      {children}
    </GradingProvider>
  );
}
