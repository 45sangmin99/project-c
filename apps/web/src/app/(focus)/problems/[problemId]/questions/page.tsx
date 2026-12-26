import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findSampleProblem, getSampleQuestions } from '@/app/sample-problems';
import { AnswerSession } from '@/components/attempt/answer-session';
import { ProctoringGate } from '@/components/proctoring/proctoring-gate';

export const metadata: Metadata = { title: '제출 후 질문 · AI 백준' };

// 남은 시간은 서버가 잰다. 응시 API가 생기면 그 값을 넘긴다.
const SAMPLE_SECONDS_LEFT = 10 * 60;

export default async function QuestionsPage({
  params,
}: PageProps<'/problems/[problemId]/questions'>) {
  const { problemId } = await params;
  const problem = findSampleProblem(problemId);
  if (!problem) {
    notFound();
  }
  return (
    <ProctoringGate>
      <AnswerSession
        problemId={problem.id}
        problemTitle={problem.title}
        questions={getSampleQuestions(problemId)}
        secondsLeft={SAMPLE_SECONDS_LEFT}
      />
    </ProctoringGate>
  );
}
