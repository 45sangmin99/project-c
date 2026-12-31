import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { PracticeWorkspace } from '@/components/solver/practice/practice-workspace';
import { StudioPreview } from '@/components/solver/practice/studio-preview';
import {
  isFreePractice,
  practiceStudio,
} from '@/components/solver/practice/practice-surface';
import { assignedCases, exampleLink } from '@/lib/server/replays/assigned';
import { TossPractice } from '@/components/solver/toss-practice';
import { requireLogin } from '@/lib/server/require-login';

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
  const workspace = await usesWorkspace(
    problemId,
    problem.practice?.publication,
  );
  const form =
    problemId === 'toss-scheduling' &&
    problem.practice &&
    !workspace &&
    query.attempt === undefined &&
    query.version === undefined;
  if (
    query.mode === 'exam' ||
    query.invite !== undefined ||
    (!workspace && !form)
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
  if (form) return <TossPractice key={user.id} owner={user.id} />;
  const practice = problem.practice;
  const studio = practiceStudio(problemId);
  if (workspace && studio && isFreePractice(query)) {
    const report = assignedCases(user.id).find(
      (item) => item.problemId === problemId,
    );
    const problemHref = '/problems/' + problemId;
    return (
      <StudioPreview
        key={problem.id}
        src={studio}
        title={problem.title}
        problemHref={problemHref}
        resultHref={report ? exampleLink(report).href : problemHref}
      />
    );
  }
  if (query.preview !== undefined) redirect('/problems/' + problem.id);
  const sections = practice?.sections ?? [];
  return (
    <PracticeWorkspace
      key={problem.id}
      problemId={problem.id}
      title={problem.title}
      client={problem.client}
      request={practice?.publication ? '' : problem.request}
      sectionVersionId={practice?.publication?.versionId}
      sections={
        practice?.publication
          ? undefined
          : practice?.statement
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
