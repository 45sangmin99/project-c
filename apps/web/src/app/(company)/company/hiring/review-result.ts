'use server';

import { isGeneratedExam } from '@project-c/contracts';
import { findExamResult } from '@/app/exam-results';
import {
  getCandidates,
  standardCandidates,
} from '@/components/company/assessment/candidates';
import { findCompanyExam, findAssessments } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export async function reviewResult(examId: string, applicantId: string) {
  await requireLogin('/company/hiring');
  const exam = await findCompanyExam(examId);
  const applicant = exam?.applicants.find((a) => a.id === applicantId);
  if (
    !exam ||
    !applicant ||
    ('hasWithdrawn' in applicant && applicant.hasWithdrawn) ||
    applicant.state !== 'completed'
  )
    return null;
  if (!isGeneratedExam(exam.problemId)) {
    const result = findExamResult(applicant);
    if (!result) return null;
    return (
      standardCandidates(exam, [result]).find(
        (c) => c.person.id === applicantId,
      )?.score ?? null
    );
  }
  const data = await findAssessments(examId, applicantId);
  const assessment = data.assessments.find((x) => x.id === examId);
  if (
    !assessment ||
    ('withdrawn' in data &&
      Array.isArray(data.withdrawn) &&
      data.withdrawn.includes(applicantId))
  )
    return null;
  const score = getCandidates(data, assessment).find(
    (c) => c.person.id === applicantId,
  )?.score;
  return score && !score.pending ? score : null;
}
