import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { PracticeWorkspace } from '@/components/solver/practice/practice-workspace';
import { shouldRehearse } from '@/lib/rehearsal';
import { requireLogin } from '@/lib/server/require-login';
import { Rehearsal } from '../../../demo/practice/rehearsal';

export const metadata: Metadata = { title: '문제 풀이' };

export default async function SolvePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/solve'>) {
  const { problemId } = await params;
  const query = await searchParams;
  if (typeof query.invite === 'string')
    redirect('/invite/' + encodeURIComponent(query.invite));
  const problem = await getProblem(problemId);
  if (!problem) notFound();
  if (
    query.mode === 'exam' ||
    query.invite !== undefined ||
    !(await usesWorkspace(problemId, problem.practice?.publication))
  )
    redirect('/problems/' + problem.id);
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      typeof value === 'string' ? [[name, value]] : [],
    ),
  );
  const user = await requireLogin(
    `/problems/${problem.id}/solve${search.size > 0 ? `?${search}` : ''}`,
  );
  if (!user)
    return (
      <main className="container py-12" role="alert">
        이 환경에서는 웹 로그인이 필요합니다.
      </main>
    );
  if (shouldRehearse(problem.id, query.rehearsal)) {
    return <Rehearsal isProctored />;
  }
  const practice = problem.practice;
  const sections = practice?.sections ?? [];
  return (
    <PracticeWorkspace
      key={problem.id}
      problemId={problem.id}
      title={problem.title}
      client={problem.client}
      request={problem.request}
      sectionVersionId={practice?.publication?.versionId}
      sections={
        practice?.statement
          ? [{ title: '문제 지문', items: [practice.statement] }, ...sections]
          : sections
      }
      versionId={
        practice?.publication &&
        (typeof query.version === 'string'
          ? query.version
          : practice.publication.versionId)
      }
      initialId={typeof query.attempt === 'string' ? query.attempt : undefined}
    />
  );
}
