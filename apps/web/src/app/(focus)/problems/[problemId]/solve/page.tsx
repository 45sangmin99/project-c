import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sampleAttempts } from '@/app/sample-attempts';
import { getProblemWithStatement } from '@/lib/practice-catalog';
import { TOOL_NAMES } from '@/components/attempt/tool-picker';
import { Workspace } from '@/components/solver/workspace';

export const metadata: Metadata = { title: '문제 풀이' };

export default async function SolvePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/solve'>) {
  const { problemId } = await params;
  const problem = await getProblemWithStatement(problemId, true);
  if (!problem) notFound();

  const { tool, mode } = await searchParams;
  const agent = TOOL_NAMES[tool === 'claude-code' ? 'claude-code' : 'codex'];
  const isExam = mode === 'exam';
  const paused =
    !isExam &&
    sampleAttempts.find(
      (attempt) =>
        attempt.problemId === problemId && attempt.state === 'paused',
    );
  return (
    <Workspace
      key={`${problemId}-${isExam}`}
      problem={{ ...problem, agent }}
      isExam={isExam}
      seconds={
        problem.timeLimitMinutes === null
          ? null
          : (problem.timeLimitMinutes - (paused ? paused.usedMinutes : 0)) * 60
      }
    />
  );
}
