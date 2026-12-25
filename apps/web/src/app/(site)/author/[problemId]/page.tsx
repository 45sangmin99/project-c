import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findSampleMyProblem } from '@/app/sample-my-problems';
import { ProblemEditor } from '@/components/author/problem-editor';

type EditProblemPageProps = PageProps<'/author/[problemId]'>;

export async function generateMetadata({
  params,
}: EditProblemPageProps): Promise<Metadata> {
  const { problemId } = await params;
  const problem = findSampleMyProblem(problemId);
  return problem ? { title: `${problem.content.title} · AI 백준` } : {};
}

export default async function EditProblemPage({
  params,
}: EditProblemPageProps) {
  const { problemId } = await params;
  const problem = findSampleMyProblem(problemId);
  if (!problem) {
    notFound();
  }
  return (
    <main className="pt-[30px] pb-18">
      <ProblemEditor key={problem.id} problem={problem} />
    </main>
  );
}
