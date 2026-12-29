import type {
  ApplicantResult,
  CriterionEvidence,
} from '@/components/company/applicant-result';
import type { CompanyExam, ExamApplicant } from '@/components/company/exam';
import {
  SKILLS,
  type Skill,
  type SkillScores,
} from '@/components/report/skills';
function sumPoints(criteria: readonly CriterionEvidence[]): number {
  return criteria.reduce((sum, { points }) => sum + points, 0);
}

function calculateScores(
  criteria: Readonly<Record<Skill, readonly CriterionEvidence[]>>,
): SkillScores {
  const scores = {
    설계: 0,
    결과물: 0,
    '리소스 활용': 0,
    이해도: 0,
    검증: 0,
    소통: 0,
  };
  for (const skill of SKILLS) {
    scores[skill] = sumPoints(criteria[skill]);
  }
  return scores;
}

/** 시험을 마치지 않았으면 결과가 없다. */
export function findExamResult(
  applicant: ExamApplicant,
): ApplicantResult | undefined {
  const result = applicant.report;
  if (
    !result ||
    applicant.finishedOn === null ||
    applicant.usedMinutes === null
  ) {
    return undefined;
  }
  return {
    ...result,
    id: applicant.id,
    name: applicant.name,

    finishedOn: applicant.finishedOn,
    usedMinutes: applicant.usedMinutes,
    scores: calculateScores(result.criteria),
  };
}

export function getExamResults(exam: CompanyExam): readonly ApplicantResult[] {
  return exam.applicants.flatMap(
    (applicant) => findExamResult(applicant) ?? [],
  );
}
