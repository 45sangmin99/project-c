import {
  type Assessment,
  type Criterion,
  type CriterionResult,
  type EvaluationAxis,
  type EvaluationGate,
  type GeneratedProblem,
  type Skill,
} from '@project-c/contracts';

export interface Score {
  readonly points: number | null;
  readonly maxPoints: number;
  readonly percent: number | null;
}

export interface ScoredCriterion {
  readonly criterion: Criterion;
  readonly result: CriterionResult;
  readonly maxPoints: number;
  readonly points: number | null;
  readonly problem: GeneratedProblem;
}

export interface AssessmentScore {
  readonly total: Score;
  readonly skills: Readonly<Record<Skill, Score>>;
  readonly axes: Readonly<Record<EvaluationAxis, Score>>;
  readonly gates: Readonly<Record<EvaluationGate, Score>>;
  readonly items: readonly ScoredCriterion[];
  readonly unmet: readonly ScoredCriterion[];
  readonly pending: boolean;
}

function sum(items: readonly ScoredCriterion[]): Score {
  const maxPoints = items.reduce((total, item) => total + item.maxPoints, 0);
  const points =
    maxPoints === 0 || items.some((item) => item.points === null)
      ? null
      : items.reduce((total, item) => total + (item.points ?? 0), 0);
  return {
    maxPoints,
    points,
    percent: points === null ? null : (points / maxPoints) * 100,
  };
}

export function scoreAssessment(
  assessment: Assessment,
  results: readonly CriterionResult[],
): AssessmentScore {
  const byCriterion = new Map(
    results.map((result) => [result.criterionId, result]),
  );
  const entries = assessment.problems.flatMap((problem) =>
    problem.criteria.map((criterion) => {
      const result: CriterionResult = byCriterion.get(criterion.id) ?? {
        criterionId: criterion.id,
        rate: 'pending',
        reasoning: '채점 결과가 없습니다.',
        traceIds: [],
      };
      return { criterion, problem, result };
    }),
  );

  // 문제 경계를 넘어 같은 역량에만 재분배한다. 보류 항목의 원래 몫은 남겨 둔다.
  const applicable = new Map<Skill, number>();
  for (const { criterion, result } of entries) {
    if (result.rate !== 'not-applicable') {
      applicable.set(
        criterion.skill,
        (applicable.get(criterion.skill) ?? 0) + criterion.maxPoints,
      );
    }
  }
  const items = entries.map(
    ({ criterion, result, problem }): ScoredCriterion => {
      const { skill } = criterion;
      const budget = assessment.weights[skill];
      const base = applicable.get(skill) ?? 0;
      const excluded = result.rate === 'not-applicable';
      // 전체가 해당 없음인 역량의 예산은 임의로 다른 역량에 넘기지 않는다.
      const maxPoints =
        base === 0
          ? criterion.maxPoints
          : excluded
            ? 0
            : (criterion.maxPoints / base) * budget;
      const points =
        typeof result.rate === 'number'
          ? (maxPoints * result.rate) / 100
          : excluded && base > 0
            ? 0
            : null;
      return { criterion, result, problem, maxPoints, points };
    },
  );
  const total = sum(items);
  const skill = (value: Skill) =>
    sum(items.filter(({ criterion }) => criterion.skill === value));
  const gate = (value: EvaluationGate) =>
    sum(items.filter(({ criterion }) => criterion.gate === value));
  const axis = (value: EvaluationAxis) =>
    sum(items.filter(({ criterion }) => criterion.axis === value));
  return {
    total,
    skills: {
      설계: skill('설계'),
      결과물: skill('결과물'),
      '리소스 활용': skill('리소스 활용'),
      이해도: skill('이해도'),
      검증: skill('검증'),
      소통: skill('소통'),
    },
    gates: { quality: gate('quality'), functional: gate('functional') },
    axes: { 기술: axis('기술'), 의도: axis('의도'), 인지: axis('인지') },
    items,
    pending: total.points === null,
    unmet: items.filter(
      ({ criterion, result }) =>
        criterion.isMandatory &&
        typeof result.rate === 'number' &&
        result.rate < criterion.minimumPassRate,
    ),
  };
}
