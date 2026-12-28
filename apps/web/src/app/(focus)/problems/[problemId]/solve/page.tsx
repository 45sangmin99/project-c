import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sampleAttempts } from '@/app/sample-attempts';
import { findSampleInvite } from '@/app/sample-invites';
import { getProblemWithStatement } from '@/lib/practice-catalog';
import { TOOL_NAMES } from '@/components/attempt/tool-picker';
import { ProctoringGate } from '@/components/proctoring/proctoring-gate';
import { Workspace } from '@/components/solver/workspace';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';

export const metadata: Metadata = { title: '문제 풀이' };

export default async function SolvePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/solve'>) {
  const { problemId } = await params;
  const problem = await getProblemWithStatement(problemId, true);
  if (!problem) notFound();

  const { tool, mode, invite: token } = await searchParams;
  const agent = TOOL_NAMES[tool === 'claude-code' ? 'claude-code' : 'codex'];
  const isExam = mode === 'exam';
  const paused =
    !isExam &&
    sampleAttempts.find(
      (attempt) =>
        attempt.problemId === problemId && attempt.state === 'paused',
    );
  const prepareHref = isExam
    ? findProctoredPrepareHref(problemId, token)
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
  token: string | string[] | undefined,
): string | undefined {
  const invite =
    typeof token === 'string' ? findSampleInvite(token) : undefined;
  if (!isProctoringEnabled() || invite?.isProctored === false) {
    return undefined;
  }
  const prepareHref = `/problems/${problemId}/prepare`;
  return invite ? `${prepareHref}?invite=${invite.token}` : prepareHref;
}
