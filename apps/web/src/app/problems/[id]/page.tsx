import { notFound } from 'next/navigation';
import { PROBLEMS } from '@/catalog';
import { ProblemView } from '../problem-view';

export default async function ProblemPage({
  params,
  searchParams,
}: PageProps<'/problems/[id]'>) {
  const { id } = await params;
  const { result } = await searchParams;
  const problem = PROBLEMS.find((entry) => entry.id === id);
  if (!problem) {
    notFound();
  }
  return (
    <ProblemView
      key={id + '-' + String(result)}
      problem={problem}
      resultTime={Number(result) || 0}
    />
  );
}
