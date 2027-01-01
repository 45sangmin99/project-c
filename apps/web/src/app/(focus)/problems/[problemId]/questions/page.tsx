import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { getSampleQuestions } from '@/app/sample-problems';
import { AnswerSession } from '@/components/attempt/answer-session';
import { ProctoringGate } from '@/components/proctoring/proctoring-gate';

export const metadata: Metadata = { title: '제출 후 질문' };

// 남은 시간은 서버가 잰다. 응시 API가 생기면 그 값을 넘긴다.
const SAMPLE_SECONDS_LEFT = 10 * 60;

export default async function QuestionsPage({
  params,
}: PageProps<'/problems/[problemId]/questions'>) {
  const { problemId } = await params;
  const problem = await getProblem(problemId, false, {
    forAttempt: true,
  });
  if (!problem) {
    notFound();
  }
  if (problem.practice && !problem.practice.questions.length) {
    redirect(`/problems/${problem.id}/result`);
  }
  return (
    <ProctoringGate>
      <AnswerSession
        key={problem.id}
        problemId={problem.id}
        isSample={!problem.practice}
        problemTitle={problem.title}
        questions={problem.practice?.questions ?? getSampleQuestions(problemId)}
        secondsLeft={SAMPLE_SECONDS_LEFT}
      />
    </ProctoringGate>
  );
}
