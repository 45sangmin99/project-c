import { notFound } from 'next/navigation';
import { loadPersonalReview } from '@/lib/server/replays/personal';
import { AdeReplay } from '@/components/solver/replay/ade-replay';
export const metadata = {
  title: '풀이 복기',
  robots: { index: false },
  referrer: 'no-referrer' as const,
};
export default async function Review({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/review/ade'>) {
  const { problemId } = await params;
  const { attempt, step, trial, case: example } = await searchParams;
  if (trial !== undefined || example !== undefined) notFound();
  const data = await loadPersonalReview(problemId, attempt);
  return (
    <AdeReplay key={data.attemptId} data={data} initial={Number(step) || 1} />
  );
}
