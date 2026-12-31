import { z } from 'zod';
export const assessmentType = z.enum([
  'knowledge',
  'application',
  'professional',
]);
export type AssessmentType = z.infer<typeof assessmentType>;
export const generationKinds = {
  auto: '자동 선택',
  policy: '규정 판정',
  trend: '성과 지표',
  audit: '중복·누락 검증',
  plan: '일정 조율',
  stock: '동시성 구현',
  retry: '중복 요청 구현',
  incident: '장애 분석',
  project: '자유 실무 과제',
} as const;
const level = z.enum(['초급', '중급', '고급']);
const line = z.string().trim().min(2).max(2200);
const triple = z.array(line).length(3);
const changes = z.strictObject({
  title: line.max(60),
  background: line.max(1000),
  questions: triple,
  submission: line,
  materials: z.string().max(6500),
  requirements: z.string().max(2200),
  example: line,
  interview: triple,
  rubric: triple,
});
// 삭제 확인창을 연 시점과 서버 상태가 같을 때만 삭제할 수 있다.
export const generationDeleteState = z.enum([
  'HOLD',
  'FAILED',
  'PASSED',
  'UPLOAD_FAILED',
  'PUBLISHED',
]);
export const generationAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('delete'),
    key: z.uuid(),
    id: z.uuid(),
    state: generationDeleteState,
  }),
  z.strictObject({
    action: z.literal('create'),
    key: z.uuid(),
    prompt: z.string().trim().min(2).max(7000),
    level,
    kind: z.enum(Object.keys(generationKinds)),
    assessment: assessmentType.optional(),
    ids: z.array(z.uuid()).max(3),
  }),
  z.strictObject({
    action: z.literal('revise'),
    key: z.uuid(),
    id: z.uuid(),
    changes,
  }),
  z.strictObject({ action: z.literal('repair'), key: z.uuid(), id: z.uuid() }),
  z.strictObject({ action: z.literal('publish'), key: z.uuid(), id: z.uuid() }),
  z.strictObject({ action: z.literal('retry'), key: z.uuid(), id: z.uuid() }),
  z.strictObject({
    action: z.literal('settings'),
    key: z.uuid(),
    revision: z.int(),
    automatic: z.boolean(),
    publishing: z.boolean(),
    stopped: z.boolean(),
  }),
]);
export type GenerationAction = z.infer<typeof generationAction>;
export const generationHeading = z.object({
  assessment: assessmentType.nullish(),
  id: z.uuid(),
  title: z.string(),
  state: z.string(),
  revision: z.number(),
  error: z.string().nullable(),
  published: z.string().nullable(),
  created: z.string(),
});
export const generationDashboard = z.object({
  health: z.object({
    preview: z.boolean().optional(),
    assessmentReady: z.boolean().optional(),
    repairReady: z.boolean().optional(),
    reviewRecoveryReady: z.boolean().optional(),
    online: z.boolean(),
    fault: z.string().nullable(),
    indexed: z.number(),
    revision: z.number(),
    automatic: z.boolean(),
    publishing: z.boolean(),
    stopped: z.boolean(),
    validated: z.array(z.string()),
    calls: z.number(),
    limit: z.number(),
  }),
  sources: z.array(
    z.object({
      version: z.uuid(),
      title: z.string(),
      state: z.string(),
      points: z.number(),
      report: z.object({
        observations: z.array(
          z.object({ name: z.string(), max: z.number(), score: z.number() }),
        ),
      }),
    }),
  ),
  jobs: z.array(generationHeading),
});
export type GenerationDashboard = z.infer<typeof generationDashboard>;
export const generationDetail = generationHeading.extend({
  canRepair: z.boolean().optional(),
  recoverReview: z.boolean().optional(),
  repairs: z
    .array(
      z.object({
        round: z.int().min(1).max(2),
        cause: z.string().max(600),
        evidence: z.string().max(600),
        plan: z.string().max(600),
        outcome: z.enum(['CHECKING', 'PASSED', 'HOLD', 'INTERRUPTED']),
      }),
    )
    .max(2)
    .optional(),
  attachments: z
    .array(
      z.object({
        path: z.enum([
          'brief.pdf',
          'evidence.png',
          'ledger.xlsx',
          'events.txt',
        ]),
        body: z.base64().max(250000),
      }),
    )
    .max(4)
    .optional(),
  prompt: z.string(),
  parent: z.uuid().nullable(),
  draft: z
    .object({
      kind: z.string(),
      assessment: assessmentType.optional(),
      candidate: z.object({
        title: z.string(),
        background: z.string(),
        minutes: z.number(),
        level,
        rules: z.array(z.string()),
        questions: triple,
        submission: z.string(),
        materials: z.string(),
        columns: z.array(z.string()),
        rows: z.array(z.array(z.union([z.number(), z.string()]))),
      }),
      instructor: z.object({
        example: z.string(),
        answer: z.record(z.string(), z.unknown()),
        interview: triple,
        rubric: z
          .array(z.tuple([z.string(), z.number(), z.string()]))
          .length(3),
      }),
      trace: z.array(z.object({ name: z.string() })),
    })
    .nullable(),
  report: z
    .object({
      issues: z.array(z.string()),
      duplicate: z.object({
        status: z.string(),
        matches: z.array(
          z.object({
            id: z.string(),
            score: z.number(),
            reason: z.string(),
            common: z.string().optional(),
            shared: z.array(z.string()),
          }),
        ),
      }),
      review: z
        .object({ explanation: z.string(), issues: z.array(z.string()) })
        .nullable(),
    })
    .nullable(),
});
export type GenerationDetail = z.infer<typeof generationDetail>;
