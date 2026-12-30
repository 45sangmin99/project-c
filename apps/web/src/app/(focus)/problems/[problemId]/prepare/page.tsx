import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { AttemptPreparation } from '@/components/attempt/attempt-preparation';
import { BrandBar } from '@/components/brand-bar';
import { isExtraMonitorAllowed } from '@/lib/extra-monitor';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { createRehearsalHref, hasRehearsal } from '@/lib/rehearsal';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '응시 준비' };

export default async function PreparePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/prepare'>) {
  const { problemId } = await params;
  const problem = await getProblem(problemId);
  if (!problem) {
    notFound();
  }
  const { invite: token, proctoring, attempt, version } = await searchParams;
  const canProctor = isProctoringEnabled();
  const publication = problem.practice?.publication;
  const hasWorkspace =
    token === undefined && (await usesWorkspace(problem.id, publication));
  if (typeof token === 'string')
    redirect('/invite/' + encodeURIComponent(token));
  if (!hasWorkspace || !canProctor) redirect('/problems/' + problem.id);
  const search = toSearch({ invite: token, attempt, version, proctoring });
  await requireLogin(`/problems/${problem.id}/prepare${search}`);
  const isRehearsal = hasRehearsal(problem.id);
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
        solveHref={
          isRehearsal
            ? createRehearsalHref(problem.id)
            : `/problems/${problem.id}/solve${toSearch({ attempt, version })}`
        }
        canProctor={canProctor}
        allowsExtraMonitor={isExtraMonitorAllowed()}
        workspace={{
          versionId:
            typeof version === 'string' ? version : publication?.versionId,
          shouldCreateEarly: !isRehearsal && typeof attempt !== 'string',
        }}
        startsProctored={proctoring === 'on'}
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
