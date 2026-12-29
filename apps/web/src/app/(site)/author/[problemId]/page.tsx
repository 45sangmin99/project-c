import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProblemEditor } from '@/components/author/problem-editor';
import { findMyProblem } from '@/lib/server/authored-problems';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '문제 출제' };

export default async function EditProblemPage({
  params,
}: PageProps<'/author/[problemId]'>) {
  const { problemId } = await params;
  const user = await requireLogin(`/author/${problemId}`);
  const problem = user && (await findMyProblem(problemId));
  if (!problem) {
    notFound();
  }
  return (
    <main className="personal-page pt-9 pb-16 max-md:pt-6">
      <ProblemEditor
        key={problem.id}
        problem={problem}
        catalog={process.env.PROBLEM_CATALOG_ENABLED === 'true'}
      />
    </main>
  );
}
