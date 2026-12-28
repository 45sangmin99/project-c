import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { getSampleQuestions } from '@/app/sample-problems';
import { AnswerSession } from '@/components/attempt/answer-session';

export const metadata: Metadata = { title: '제출 후 질문 · AI 백준' };

export default async function QuestionsPage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/questions'>) {
  const { problemId } = await params;
  const isExam = (await searchParams).mode === 'exam';
  const problem = await getProblem(problemId);
  if (!problem) {
    notFound();
  }
  return (
    <AnswerSession
      problemId={problem.id}
      problemTitle={problem.title}
      questions={problem.practice?.questions ?? getSampleQuestions(problemId)}
      key={problemId + '-' + isExam}
      isExam={isExam}
      isSample={!problem.practice}
    />
  );
}
