import type { Assessment, GeneratedProblem } from '@project-c/contracts';

type TrialProblem = Pick<
  GeneratedProblem,
  'id' | 'title' | 'scenario' | 'instructions' | 'resources' | 'deliverables'
> & { readonly requirements: readonly string[] };

export interface TrialExam {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly jobRole: string;
  readonly timeLimitMinutes: number;
  readonly deadline: string;
  readonly problems: readonly TrialProblem[];
}

/** 응시 UI에 넘기는 필드를 명시해 채점표와 숨은 조건이 섞이지 않게 한다. */
export function toTrialExam(assessment: Assessment): TrialExam {
  const { id, version, title, jobRole, timeLimitMinutes, deadline } =
    assessment;
  return {
    id,
    version,
    title,
    jobRole,
    timeLimitMinutes,
    deadline,
    problems: assessment.problems.map((problem) => ({
      id: problem.id,
      title: problem.title,
      scenario: problem.scenario,
      instructions: problem.instructions,
      resources: problem.resources,
      deliverables: problem.deliverables,
      requirements: problem.criteria
        .filter((item) => item.isMandatory)
        .map((item) => item.name),
    })),
  };
}
