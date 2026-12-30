import type { ReactNode } from 'react';
import { currentUser } from '@/lib/server/identity';
import { assignedCases, exampleLink } from '@/lib/server/replays/assigned';
import { MusinsaFlow } from './musinsa-flow';

/** M12를 볼 수 있는 계정에서만 시연을 연다. 그 외에는 기존 응시 링크를 유지한다. */
export async function MusinsaPreview({
  children,
}: {
  readonly children: ReactNode;
}) {
  const user = await currentUser();
  if (!user) return children;
  const report = (await assignedCases(user.id)).find(
    (item) => item.id === 'M12' && item.problemId === 'musinsa',
  );
  if (!report) return children;
  return (
    <MusinsaFlow resultHref={exampleLink(report).href}>{children}</MusinsaFlow>
  );
}
