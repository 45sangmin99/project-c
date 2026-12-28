import { SKILLS, type Assessment } from '@project-c/contracts';

export type Step = Assessment['step'];

export interface PlanCheck {
  readonly label: string;
  readonly step: Step;
  readonly passed: boolean;
}

export function estimateMinutes(assessment: Assessment): number {
  return assessment.problems.reduce(
    (sum, problem) => sum + problem.estimatedMinutes,
    0,
  );
}

export function checkPlan(assessment: Assessment): PlanCheck[] {
  const {
    jobRole,
    idealCandidate,
    problems,
    weights,
    focusSkills,
    expectations,
  } = assessment;
  const criteria = problems.flatMap((problem) => problem.criteria);
  return [
    {
      label: '직무와 인재상',
      step: 1,
      passed: !!jobRole.trim() && !!idealCandidate.trim(),
    },
    {
      label: '중점 역량과 평가 항목',
      step: 2,
      passed:
        focusSkills.length > 0 &&
        focusSkills.every((skill) =>
          criteria.some((item) => item.skill === skill),
        ) &&
        expectations.every((expectation) =>
          criteria.some((item) => item.expectationIds.includes(expectation.id)),
        ),
    },
    {
      label: '배점 합계 100점',
      step: 2,
      passed:
        SKILLS.reduce((sum, skill) => sum + weights[skill], 0) === 100 &&
        SKILLS.every(
          (skill) =>
            criteria
              .filter((item) => item.skill === skill)
              .reduce((sum, item) => sum + item.maxPoints, 0) ===
            weights[skill],
        ),
    },
    {
      label: '과제별 자료와 기준',
      step: 3,
      passed:
        assessment.step >= 3 &&
        problems.length > 0 &&
        problems.every(
          (problem) =>
            problem.resources.length > 0 && problem.criteria.length > 0,
        ),
    },
    {
      label: '제한 시간 내 수행 가능',
      step: 4,
      passed:
        problems.length > 0 &&
        estimateMinutes(assessment) <= assessment.timeLimitMinutes,
    },
  ];
}

export function applicantNames(input: string): string[] {
  return [
    ...new Set(
      input
        .split(/[,\n]/)
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
}

export function parseApplicants(
  input: string,
  current: Assessment['applicants'],
): Assessment['applicants'] {
  return applicantNames(input).map(
    (name) =>
      current.find((item) => item.name === name) ?? {
        id: crypto.randomUUID(),
        name,
      },
  );
}
