import { z } from 'zod';

export const SKILLS = [
  '설계',
  '결과물',
  '리소스 활용',
  '이해도',
  '검증',
  '소통',
] as const;
export const AXES = ['기술', '의도', '인지'] as const;
export const GATES = ['quality', 'functional'] as const;
export const RATES = [0, 25, 50, 75, 100] as const;
const skill = z.enum(SKILLS);
const text = z.string().trim().min(1);
export const expectationSchema = z.object({
  id: text,
  description: text,
  skills: z.array(skill).min(1),
  reasoning: text,
});
export const criterionSchema = z.object({
  id: text,
  name: text,
  description: text,
  skill,
  axis: z.enum(AXES),
  gate: z.enum(GATES),
  expectationIds: z.array(text),
  maxPoints: z.number().positive(),
  scoringGuide: text,
  isMandatory: z.boolean(),
  minimumPassRate: z.number().min(0).max(100),
});
export const generatedProblemSchema = z.object({
  id: text,
  source: z.enum(['model', 'example']).optional(),
  requirement: text.optional(),
  title: text,
  scenario: text,
  instructions: text,
  resources: z.array(z.object({ name: text, content: text })),
  hiddenConditions: z.array(text),
  checks: z
    .array(z.object({ label: text, alternatives: z.array(text).min(1) }))
    .length(4)
    .optional(),
  deliverables: z.array(text).min(1),
  criteria: z.array(criterionSchema).min(1),
  estimatedMinutes: z.int().positive(),
});

export const modelProposalSchema = generatedProblemSchema
  .omit({ id: true, criteria: true, source: true })
  .extend({
    resources: generatedProblemSchema.shape.resources.min(1).max(5),
    hiddenConditions: z.array(text).min(1),
    checks: generatedProblemSchema.shape.checks.unwrap(),
    estimatedMinutes: z.int().positive().max(240),
    requirement: text,
    focusSkills: z.array(skill).min(1).max(6).refine(unique),
  });

// 이전 초안과 발행본에는 응시 환경이 없다. 이 경우 기존 AI 선택 방식을 유지한다.
export const examToolsSchema = z.object({
  assistant: z.enum(['choice', 'example', 'raon-1-mini', 'off']),
  'claude-code': text.max(100).nullable(),
  codex: text.max(100).nullable(),
});
export type ExamTools = z.infer<typeof examToolsSchema>;

// 초안과 발행본의 공통 입력 형식. 각 단계의 필수값은 발행 전에 검증한다.
export const assessmentSchema = z.object({
  id: text,
  version: z.int().positive(),
  title: z.string(),
  jobRole: z.string(),
  jobDescription: z.string().max(5000).optional(),
  idealCandidate: z.string(),
  expectations: z.array(expectationSchema),
  focusSkills: z.array(skill),
  weights: z.record(skill, z.number().min(0).max(100)),
  problems: z.array(generatedProblemSchema),
  unselectedProblems: z.array(generatedProblemSchema).optional(),
  timeLimitMinutes: z.int().positive(),
  deadline: z.string(),
  applicants: z.array(z.object({ id: text, name: text })),
  step: z.literal([1, 2, 3, 4, 5]),
  isProctored: z.boolean().optional(),
  tools: examToolsSchema.optional(),
  status: z.enum(['draft', 'open', 'closed']),
  updatedAt: z.iso.datetime(),
});
export const traceSchema = z.object({
  id: text,
  parentId: text.nullable(),
  problemId: text,
  timestamp: z.iso.datetime(),
  actor: z.enum(['applicant', 'ai', 'tool', 'system']),
  type: z.enum([
    'prompt',
    'response',
    'tool-call',
    'file-read',
    'file-edit',
    'execution',
    'submission',
    'answer',
  ]),
  input: z.string(),
  output: z.string(),
  fileName: text.nullable(),
});
export const criterionResultSchema = z.object({
  criterionId: text,
  rate: z.union([
    z.literal(RATES),
    z.literal('pending'),
    z.literal('not-applicable'),
  ]),
  reasoning: text,
  traceIds: z.array(text),
});
export const attemptSchema = z.object({
  id: text,
  assessmentId: text,
  assessmentVersion: z.int().positive(),
  applicantId: text,
  startedAt: z.iso.datetime(),
  submittedAt: z.iso.datetime().nullable(),
  status: z.enum(['in-progress', 'grading', 'completed', 'pending']),
  traces: z.array(traceSchema),
  results: z.array(criterionResultSchema),
});
export type Skill = z.infer<typeof skill>;
export type EvaluationAxis = (typeof AXES)[number];
export type EvaluationGate = (typeof GATES)[number];
export type Expectation = z.infer<typeof expectationSchema>;
export type Criterion = z.infer<typeof criterionSchema>;
export type GeneratedProblem = z.infer<typeof generatedProblemSchema>;
export type Assessment = z.infer<typeof assessmentSchema>;
export type Trace = z.infer<typeof traceSchema>;
export type CriterionResult = z.infer<typeof criterionResultSchema>;
export type Attempt = z.infer<typeof attemptSchema>;

function unique(ids: readonly string[]): boolean {
  return new Set(ids).size === ids.length;
}

/** 초대 시점에 사용할 전체 평가의 불변 조건을 검사한다. */
export const publishedAssessmentSchema = assessmentSchema
  .extend({
    title: text,
    jobRole: text,
    idealCandidate: text,
    expectations: z.array(expectationSchema).min(1),
    focusSkills: z.array(skill).min(1),
    problems: z.array(generatedProblemSchema).min(1),
    applicants: assessmentSchema.shape.applicants.min(1),
    deadline: z.iso.date(),
    status: z.enum(['open', 'closed']),
  })
  .superRefine((exam, context) => {
    const criteria = exam.problems.flatMap((problem) => problem.criteria);
    const behaviors = new Set(exam.expectations.map((item) => item.id));
    if (
      !unique(criteria.map((item) => item.id)) ||
      !unique(exam.problems.map((item) => item.id)) ||
      !unique(exam.applicants.map((item) => item.id)) ||
      behaviors.size !== exam.expectations.length ||
      !criteria.every((item) =>
        item.expectationIds.every((id) => behaviors.has(id)),
      )
    ) {
      context.addIssue({
        code: 'custom',
        message: '문제와 평가 기준의 연결을 확인해 주세요.',
      });
    }
    if (SKILLS.reduce((total, name) => total + exam.weights[name], 0) !== 100) {
      context.addIssue({
        code: 'custom',
        message: '역량 가중치 합계가 100%여야 합니다.',
      });
    }
    for (const name of SKILLS) {
      const allocated = criteria
        .filter((item) => item.skill === name)
        .reduce((sum, item) => sum + item.maxPoints, 0);
      if (Math.abs(allocated - exam.weights[name]) > 1e-8) {
        context.addIssue({
          code: 'custom',
          message: `${name} 배점 합계가 가중치와 일치하지 않습니다.`,
        });
      }
    }
  });
