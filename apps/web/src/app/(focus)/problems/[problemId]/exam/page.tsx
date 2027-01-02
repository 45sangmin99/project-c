import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { BrowserAssessment } from '@/components/solver/assessment/browser-assessment';
import { getProblem } from '@/lib/practice-catalog';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '시험 응시' };

export default async function ExamPage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/exam'>) {
  const { problemId } = await params;
  const { attempt } = await searchParams;
  const initialId = z.uuid().optional().safeParse(attempt);
  if (!initialId.success) notFound();
  const problem = await getProblem(problemId, false, {
    forAttempt: !!initialId.data,
  });
  if (!problem) notFound();
  const href = '/problems/' + problem.id;
  const publication = problem.practice?.publication;
  if (!publication?.assessmentType) redirect(href);
  const user = await requireLogin(
    href + '/exam' + (initialId.data ? '?attempt=' + initialId.data : ''),
  );
  if (!user)
    return (
      <main role="alert" className="container py-12">
        시험에 응시하려면 로그인이 필요해요.
      </main>
    );
  return (
    <BrowserAssessment
      key={problem.id}
      problemId={problem.id}
      title={problem.title}
      assessment={publication.assessmentType}
      minutes={publication.timeLimitMinutes}
      versionId={publication.versionId}
      initialId={initialId.data}
    />
  );
}
