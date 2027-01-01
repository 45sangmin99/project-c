import { expect, test } from 'vitest';
import {
  publishedAssessmentSchema,
  type Assessment,
  type CriterionResult,
  type Attempt,
  type Criterion,
} from '@project-c/contracts';
import { createExample, exampleAttempts } from './examples';
import { scoreAssessment } from './scoring';
import { toTrialExam } from './trial-exam';
import {
  createWorkspace,
  getAttempts,
  readWorkspace,
  saveAssessment,
  saveAttempt,
  reviewAttempt,
} from './workspace';
import { gradeTrial } from './evaluate';

const now = new Date('2026-12-29T00:00:00.000Z');
const exam = createExample(now);
const sample = exampleAttempts(exam)[0];

function checks(): { assessment: Assessment; results: CriterionResult[] } {
  const first = exam.problems[0];
  const [a, b, c] = first.criteria;
  const criteria: Criterion[] = [
    {
      ...a,
      id: 'a',
      skill: '검증',
      maxPoints: 12,
      gate: 'quality',
      isMandatory: true,
      minimumPassRate: 75,
    },
    {
      ...b,
      id: 'b',
      skill: '검증',
      maxPoints: 8,
      gate: 'functional',
      isMandatory: false,
    },
    {
      ...c,
      id: 'c',
      skill: '검증',
      maxPoints: 10,
      gate: 'functional',
      isMandatory: false,
    },
    {
      ...c,
      id: 'rest',
      skill: '결과물',
      maxPoints: 70,
      gate: 'functional',
      isMandatory: false,
    },
  ];
  const assessment: Assessment = {
    ...exam,
    weights: {
      검증: 30,
      결과물: 70,
      설계: 0,
      소통: 0,
      '리소스 활용': 0,
      이해도: 0,
    },
    problems: [
      { ...first, criteria: criteria.slice(0, 1) },
      { ...first, id: 'second', criteria: criteria.slice(1) },
    ],
  };
  const rates: CriterionResult['rate'][] = [75, 100, 'not-applicable', 100];
  const results = criteria.map(({ id }, i) => ({
    criterionId: id,
    rate: rates[i],
    reasoning: '사례',
    traceIds: [],
  }));
  return { assessment, results };
}

test('두 문제의 검증 항목에 12:8로 다시 나누고 점수와 기준 경계를 한 번만 반영한다', () => {
  const { assessment, results } = checks();
  const score = scoreAssessment(assessment, results);
  expect(score.items.map((item) => item.maxPoints)).toEqual([18, 12, 0, 70]);
  expect(score.skills.검증).toEqual({
    points: 25.5,
    maxPoints: 30,
    percent: 85,
  });
  expect(score.gates.quality.points).toBe(13.5);
  expect(score.gates.functional.points).toBe(82);
  expect(score.total.points).toBe(95.5);
  expect(score.skills.이해도.percent).toBeNull();
  expect(score.unmet).toEqual([]);
});
test('필수 미달은 점수를 유지하며 판정 보류와 분리한다', () => {
  const { assessment, results } = checks();
  const score = scoreAssessment(
    assessment,
    results.map((row) =>
      row.criterionId === 'a' ? { ...row, rate: 50 } : row,
    ),
  );
  expect(score.unmet.map((item) => item.criterion.id)).toEqual(['a']);
  expect(score.total.points).toBe(91);
  expect(score.pending).toBe(false);
  const missing = scoreAssessment(assessment, results.slice(1));
  expect(missing.total.points).toBeNull();
  expect(missing.unmet).toEqual([]);
  expect(missing.gates.functional.points).toBe(82);
});
test('역량 전체가 해당 없음이면 배점을 다른 역량으로 옮기지 않는다', () => {
  const { assessment, results } = checks();
  const score = scoreAssessment(
    assessment,
    results.map((row) =>
      row.criterionId === 'rest' ? row : { ...row, rate: 'not-applicable' },
    ),
  );
  expect(score.pending).toBe(true);
  expect(score.skills.검증.percent).toBeNull();
  expect(score.skills.결과물.maxPoints).toBe(70);
  expect(score.total.maxPoints).toBe(100);
});
test('발행은 항목 ID와 역량별 배점, 기대 행동 연결을 검사한다', () => {
  expect(publishedAssessmentSchema.safeParse(exam).success).toBe(true);
  expect(
    publishedAssessmentSchema.safeParse({
      ...exam,
      problems: [...exam.problems, ...exam.problems],
    }).success,
  ).toBe(false);
  expect(
    publishedAssessmentSchema.safeParse({
      ...exam,
      weights: { ...exam.weights, 검증: 0 },
    }).success,
  ).toBe(false);
  expect(
    publishedAssessmentSchema.safeParse({
      ...exam,
      expectations: [{ ...exam.expectations[0], id: 'other' }],
    }).success,
  ).toBe(false);
});
test('응시자에게는 공개 필수 조건만 보내고 정답 단서와 명단은 제외한다', () => {
  const trial = toTrialExam(exam);
  expect(trial.problems[0].requirements.length).toBeGreaterThan(0);
  expect(trial).not.toHaveProperty('applicants');
  for (const key of ['checks', 'hiddenConditions', 'criteria']) {
    expect(trial.problems[0]).not.toHaveProperty(key);
  }
});
test('재응시와 담당자 검토는 원래 회차와 판정을 보존한다', () => {
  const initial = createWorkspace(now);
  const review = reviewAttempt(
    initial,
    sample,
    sample.results.map((result) => ({ ...result, rate: 'pending' })),
  );
  expect(review.reviews[0].results).toEqual(sample.results);
  expect(getAttempts(review, exam, sample.applicantId)[0].status).toBe(
    'pending',
  );
  const active = {
    ...review,
    assessments: [{ ...exam, deadline: '2099-12-31' }],
  };
  const next: Attempt = {
    ...sample,
    id: 'next',
    startedAt: now.toISOString(),
    submittedAt: null,
    status: 'in-progress',
    traces: [],
    results: [],
  };
  const saved = readWorkspace(JSON.stringify(saveAttempt(active, next)));
  expect(
    getAttempts(saved, exam, sample.applicantId).map((row) => row.id),
  ).toEqual(['next', sample.id]);
  expect(() => saveAssessment(saved, exam)).toThrow('발행된 평가');
  expect(() => saveAttempt(saved, { ...next, id: 'duplicate' })).toThrow();
  expect(() => saveAttempt(saved, { ...next, assessmentVersion: 2 })).toThrow();
  expect(() => saveAttempt(saved, sample)).toThrow();
});
test('AI 대화의 정답 단서는 응시자가 제출한 근거와 구분한다', () => {
  const submitted = sample.traces.find((t) => t.type === 'submission')!;
  const ai = sample.traces.find((t) => t.actor === 'ai')!;
  const attempt = gradeTrial(exam, {
    ...sample,
    traces: [
      { ...ai, output: '120건 8건 1000만 원 검색' },
      { ...submitted, output: '확인' },
    ],
  });
  const score = scoreAssessment(exam, attempt.results);
  expect(score.gates.functional.points).toBe(0);
  expect(score.skills.이해도.points).toBeNull();
  expect(score.pending).toBe(true);
  expect(attempt.results.flatMap((item) => item.traceIds)).not.toContain(ai.id);
});

test('128건은 중복 건수 8건이나 수정 후 전환 수 120건의 근거가 아니다', () => {
  const first = sample.traces.find((t) => t.type === 'submission')!;
  const grade = (output: string) =>
    gradeTrial(exam, { ...sample, traces: [{ ...first, output }] }).results;
  expect(
    scoreAssessment(exam, grade('전환 128건')).gates.functional.points,
  ).toBe(0);
  expect(
    scoreAssessment(
      exam,
      grade('중복 8건 제외, 전환 120건, 검색 예산 1,000만 원'),
    ).gates.functional.points,
  ).toBe(10);
});
