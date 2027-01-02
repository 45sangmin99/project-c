import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getPracticeGuide } from '@/components/problems/practice-exams';
import { getProblem } from '@/lib/practice-catalog';
import { opensAde, usesWorkspace } from '@/lib/server/practice-environment';
import { PracticeWorkspace } from '@/components/solver/practice/practice-workspace';
import { BrowserStudio } from '@/components/solver/practice/browser-studio';
import { StudioPreview } from '@/components/solver/practice/studio-preview';
import {
  isFreePractice,
  isNewWorkspacePractice,
  preparationHref,
  practiceStudio,
} from '@/components/solver/practice/practice-surface';
import { assignedCases, exampleLink } from '@/lib/server/replays/assigned';
import { requireLogin } from '@/lib/server/require-login';
import { requireTrial } from '@/lib/server/trial-access';
import { SiteFooter } from '@/components/site-footer';

export const metadata: Metadata = { title: '문제 풀이' };

export default async function SolvePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/solve'>) {
  const { problemId } = await params;
  const query = await searchParams;
  if (query.trial !== undefined) {
    if (Object.keys(query).some((key) => key !== 'trial')) notFound();
    const attempt = await requireTrial(problemId, query.trial);
    return (
      <PracticeWorkspace
        key={attempt.attemptId}
        problemId={problemId}
        title={attempt.pinnedProblem?.title ?? '비회원 체험'}
        client={attempt.pinnedProblem?.client ?? ''}
        request=""
        initialId={attempt.attemptId}
        isTrial
        isAde
        resultFooter={<SiteFooter />}
      />
    );
  }
  if (typeof query.invite === 'string')
    redirect('/invite/' + encodeURIComponent(query.invite));
  const problem = await getProblem(problemId, false, {
    forAttempt: typeof query.attempt === 'string',
  });
  if (!problem) notFound();
  // 과거 연습 링크를 클릭한 것만으로 새 시험의 시간이 시작되지 않게 한다.
  if (
    problem.practice?.publication?.assessmentType &&
    typeof query.attempt !== 'string'
  )
    redirect('/problems/' + problem.id);
  const preview = isFreePractice(query);
  const musinsaCodex =
    problemId === 'musinsa' &&
    query.workspace === '1' &&
    query.codex === '1' &&
    query.preview === undefined &&
    query.mode === undefined;
  if (
    query.mode === 'exam' ||
    query.invite !== undefined ||
    (!preview &&
      !(await usesWorkspace(problemId, problem.practice?.publication)))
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
  // 직접 연 가상환경 링크도 안내를 거친다. 준비를 마친 응시와 자유 연습은 그대로 연다.
  if (
    !musinsaCodex &&
    isNewWorkspacePractice(query) &&
    practice &&
    getPracticeGuide(problemId, practice)
  ) {
    redirect(preparationHref(problemId, versionId, undefined, 'off'));
  }
  const studio = practiceStudio(problemId);
  if (studio && preview) {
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
  const sections = practice?.sections ?? [];
  if (preview) {
    // 자유 연습에는 문제 상세에 공개된 필드만 넘긴다. 비공개 파일은 가상환경을 시작한 뒤에 열린다.
    return (
      <BrowserStudio
        key={problem.id}
        problem={{
          problemId: problem.id,
          title: problem.title,
          client: problem.client,
          request: problem.request,
          sections: practice?.statement
            ? [{ title: '문제 지문', items: [practice.statement] }, ...sections]
            : sections,
        }}
        minutes={problem.timeLimitMinutes}
      />
    );
  }
  if (query.preview !== undefined) redirect('/problems/' + problem.id);
  return (
    <PracticeWorkspace
      key={problem.id}
      problemId={problem.id}
      title={problem.title}
      client={problem.client}
      assessmentType={practice?.publication?.assessmentType}
      musinsaCodex={musinsaCodex}
      request={practice?.publication && !musinsaCodex ? '' : problem.request}
      sectionVersionId={practice?.publication?.versionId}
      sections={
        practice?.publication && !musinsaCodex
          ? undefined
          : practice?.statement
            ? [{ title: '문제 지문', items: [practice.statement] }, ...sections]
            : sections
      }
      versionId={versionId}
      prepared={query.prepared === '1'}
      isAde={musinsaCodex || opensAde(query.studio)}
      initialId={typeof query.attempt === 'string' ? query.attempt : undefined}
    />
  );
}
