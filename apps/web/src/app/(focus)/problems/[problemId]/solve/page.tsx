import { canPracticeInBrowser } from '@/lib/browser-practice';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { sampleAttempts } from '@/app/sample-attempts';
import { getProblem, getProblemWithStatement } from '@/lib/practice-catalog';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { PracticeWorkspace } from '@/components/solver/practice/practice-workspace';
import { TOOL_NAMES } from '@/components/attempt/tool-picker';
import { ProctoringGate } from '@/components/proctoring/proctoring-gate';
import { Workspace } from '@/components/solver/workspace';
import type { Invite } from '@/components/invite/invite';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findInvite } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '문제 풀이' };

export default async function SolvePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/solve'>) {
  const { problemId } = await params;
  const query = await searchParams;
  const { tool, mode, invite: token } = query;
  const overview =
    mode !== 'exam' && !token ? await getProblem(problemId) : undefined;
  const inBrowser =
    !!overview &&
    !query.attempt &&
    canPracticeInBrowser(overview.practice?.publication);
  const personal =
    !inBrowser &&
    !!overview &&
    (await usesWorkspace(problemId, overview.practice?.publication));
  const problem =
    personal || inBrowser
      ? overview
      : await getProblemWithStatement(problemId, true);
  if (!problem) notFound();
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      typeof value === 'string' ? [[name, value]] : [],
    ),
  );
  const user = await requireLogin(
    `/problems/${problem.id}/solve${search.size > 0 ? `?${search}` : ''}`,
  );
  if (personal) {
    if (!user)
      return (
        <main className="container py-12" role="alert">
          이 환경에서는 웹 로그인이 필요합니다.
        </main>
      );
    return (
      <PracticeWorkspace
        key={problem.id}
        problemId={problem.id}
        title={problem.title}
        client={problem.client}
        request={problem.request}
        versionId={
          problem.practice?.publication &&
          (typeof query.version === 'string'
            ? query.version
            : problem.practice.publication.versionId)
        }
        initialId={
          typeof query.attempt === 'string' ? query.attempt : undefined
        }
      />
    );
  }
  const agent = TOOL_NAMES[tool === 'claude-code' ? 'claude-code' : 'codex'];
  const isExam = mode === 'exam';
  const paused =
    !isExam &&
    sampleAttempts.find(
      (attempt) =>
        attempt.problemId === problemId && attempt.state === 'paused',
    );
  const invite =
    isExam && typeof token === 'string' ? await findInvite(token) : null;
  // 다른 사람의 초대로 문제를 열지 못하게 한다.
  if (invite && !invite.hasConsented) {
    redirect(`/invite/${invite.token}`);
  }
  const prepareHref = isExam
    ? findProctoredPrepareHref(problemId, invite)
    : undefined;
  return (
    <ProctoringGate
      isFullHeight
      requiredExam={
        prepareHref === undefined ? undefined : { problemId, prepareHref }
      }
    >
      <Workspace
        key={`${problemId}-${isExam}`}
        problem={{ ...problem, agent }}
        isExam={isExam}
        seconds={
          problem.timeLimitMinutes === null
            ? null
            : (problem.timeLimitMinutes - (paused ? paused.usedMinutes : 0)) *
              60
        }
      />
    </ProctoringGate>
  );
}

/** 초대를 알 수 없으면 감독이 필요한 시험으로 본다. 주소에서 초대를 지워 피할 수 없게 한다. */
function findProctoredPrepareHref(
  problemId: string,
  invite: Invite | null,
): string | undefined {
  if (!isProctoringEnabled() || invite?.isProctored === false) {
    return undefined;
  }
  const prepareHref = `/problems/${problemId}/prepare`;
  return invite ? `${prepareHref}?invite=${invite.token}` : prepareHref;
}
