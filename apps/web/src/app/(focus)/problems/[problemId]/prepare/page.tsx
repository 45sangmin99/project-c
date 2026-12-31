import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { getPracticeGuide } from '@/components/problems/practice-exams';
import { AttemptPreparation } from '@/components/attempt/attempt-preparation';
import { BrandBar } from '@/components/brand-bar';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '응시 준비' };

export default async function PreparePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/prepare'>) {
  const { problemId } = await params;
  const { invite: token, proctoring, attempt, version } = await searchParams;
  const problem = await getProblem(problemId, false, {
    forAttempt: typeof attempt === 'string',
  });
  if (!problem) {
    notFound();
  }
  const canProctor = isProctoringEnabled();
  const publication = problem.practice?.publication;
  const hasWorkspace =
    token === undefined && (await usesWorkspace(problem.id, publication));
  if (typeof token === 'string')
    redirect('/invite/' + encodeURIComponent(token));
  if (publication?.assessmentType) {
    redirect(
      '/problems/' +
        problem.id +
        (typeof attempt === 'string'
          ? '/solve?attempt=' + encodeURIComponent(attempt)
          : ''),
    );
  }
  const guide = problem.practice
    ? getPracticeGuide(problemId, problem.practice)
    : undefined;
  const freePractice = !!guide && proctoring === 'off';
  if (!hasWorkspace || (!freePractice && !canProctor))
    redirect('/problems/' + problem.id);
  const search = toSearch({ invite: token, attempt, version, proctoring });
  const user = await requireLogin(`/problems/${problem.id}/prepare${search}`);
  if (guide && !user) redirect('/problems/' + problem.id);
  return (
    <>
      <BrandBar />
      <AttemptPreparation
        problem={{
          id: problem.id,
          title: problem.title,
          timeLimitMinutes:
            publication?.timeLimitMinutes ?? problem.timeLimitMinutes,
        }}
        solveHref={`/problems/${problem.id}/solve${toSearch({ attempt, version, prepared: '1' })}`}
        canProctor={canProctor && !freePractice}
        workspace={{
          versionId:
            typeof version === 'string' ? version : publication?.versionId,
          attemptId: typeof attempt === 'string' ? attempt : undefined,
        }}
        startsProctored={proctoring === 'on'}
        guide={freePractice || proctoring === 'on' ? guide : undefined}
      />
    </>
  );
}

/** 값이 하나인 것만 주소에 붙인다. */
function toSearch(
  query: Readonly<Record<string, string | string[] | undefined>>,
): string {
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      typeof value === 'string' ? [[name, value]] : [],
    ),
  );
  return search.size > 0 ? `?${search}` : '';
}
