import { isGeneratedExam } from '@project-c/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSampleResults } from '@/app/sample-applicant-results';
import { CandidateComparison } from '@/components/company/assessment/candidate-comparison';
import { standardRow } from '@/components/company/assessment/company-list';
import { findCompanyExam, findAssessments } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '지원자 역량 비교' };

export default async function ComparePage({
  params,
}: PageProps<'/company/exams/[examId]/compare'>) {
  const { examId } = await params;
  await requireLogin(`/company/exams/${examId}/compare`);
  if (examId.startsWith('local-') || examId.startsWith('sample-')) {
    return <CandidateComparison examId={examId} />;
  }
  const exam = await findCompanyExam(examId);
  if (!exam) {
    notFound();
  }
  if (isGeneratedExam(exam.problemId)) {
    return (
      <CandidateComparison
        examId={examId}
        opening={exam.opening}
        server={await findAssessments(examId)}
      />
    );
  }
  return (
    <CandidateComparison
      examId={examId}
      opening={exam.opening}
      standard={standardRow(exam, getSampleResults(exam))}
    />
  );
}
