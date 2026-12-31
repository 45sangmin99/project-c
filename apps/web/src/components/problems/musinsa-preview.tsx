import { checkAdmin } from '@/lib/server/require-admin';
import type { ReactNode } from 'react';
import { currentUser } from '@/lib/server/identity';
import { assignedCases, exampleLink } from '@/lib/server/replays/assigned';
import { MusinsaFlow } from './musinsa-flow';

/** 공통 결과는 모든 회원에게 연결하고, 시연 모달은 관리자만 사용한다. */
export async function MusinsaPreview({
  children,
}: {
  readonly children: ReactNode;
}) {
  const user = await currentUser();
  if (!user) return children;
  const report = assignedCases(user.id).find(
    (item) => item.id === 'M12' && item.problemId === 'musinsa',
  );
  if (!report) return children;
  return (
    <MusinsaFlow
      enableModal={await checkAdmin(user.id)}
      resultHref={exampleLink(report).href}
    >
      {children}
    </MusinsaFlow>
  );
}
