import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getPracticeGuide } from '@/components/problems/practice-exams';
import { getProblem } from '@/lib/practice-catalog';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { PracticeWorkspace } from '@/components/solver/practice/practice-workspace';
import { StudioPreview } from '@/components/solver/practice/studio-preview';
import {
  isNewPractice,
  preparationHref,
  practiceStudio,
} from '@/components/solver/practice/practice-surface';
import { assignedCases, exampleLink } from '@/lib/server/replays/assigned';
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
  const practice = problem.practice;
  const versionId =
    practice?.publication &&
    (typeof query.version === 'string'
      ? query.version
      : practice.publication.versionId);
  // 홈·도우미의 직접 시작 링크도 같은 동의 및 안내를 거친다. 이어 풀기는 그대로 연다.
  if (
    isNewPractice(query) &&
    practice &&
    getPracticeGuide(problemId, practice)
  ) {
    redirect(preparationHref(problemId, versionId, undefined, 'off'));
  }
  const studio = practiceStudio(problemId);
  if (
    studio &&
    query.preview === '1' &&
    !query.attempt &&
    query.prepared !== '1'
  ) {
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
      versionId={versionId}
      initialId={typeof query.attempt === 'string' ? query.attempt : undefined}
    />
  );
}
