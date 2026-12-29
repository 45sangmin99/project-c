import { canPracticeInBrowser } from '@/lib/browser-practice';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { AttemptPreparation } from '@/components/attempt/attempt-preparation';
import { BrandBar } from '@/components/brand-bar';
import { getInvitePhase } from '@/components/invite/invite';
import { isExtraMonitorAllowed } from '@/lib/extra-monitor';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findInvite } from '@/lib/server/exams';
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
    token === undefined &&
    (!!attempt || !canPracticeInBrowser(publication)) &&
    (await usesWorkspace(problem.id, publication));
  // 공개 과제는 감독을 켤 때만 준비할 것이 있다. 회원이 낸 문제는 가상 환경에서만 풀 수 있다.
  if (
    problem.practice &&
    (!canProctor || (publication?.source === '회원 출제' && !hasWorkspace))
  ) {
    redirect(`/problems/${problem.id}`);
  }
  const search = toSearch({ invite: token, attempt, version, proctoring });
  await requireLogin(`/problems/${problem.id}/prepare${search}`);
  const invite = typeof token === 'string' ? await findInvite(token) : null;
  if (typeof token === 'string' && invite?.problemId !== problemId) {
    notFound();
  }
  // 내 초대가 아니거나, 동의하지 않았거나, 기간이 아니면 초대 화면에서 이유를 보여 준다.
  if (invite && !(invite.hasConsented && getInvitePhase(invite) === 'open')) {
    redirect(`/invite/${invite.token}`);
  }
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
          hasWorkspace
            ? `/problems/${problem.id}/solve${toSearch({ attempt, version })}`
            : undefined
        }
        canProctor={canProctor}
        allowsExtraMonitor={isExtraMonitorAllowed()}
        workspace={
          hasWorkspace
            ? {
                versionId:
                  typeof version === 'string'
                    ? version
                    : publication?.versionId,
                isResuming: typeof attempt === 'string',
              }
            : undefined
        }
        startsProctored={proctoring === 'on'}
        invite={invite ?? undefined}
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
