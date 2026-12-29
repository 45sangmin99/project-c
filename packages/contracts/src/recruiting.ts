import { z } from 'zod';
import { MAX_EXAM_INVITES } from './exams.js';

export const hiringStages = [
  '서류',
  'AI 평가',
  '면접',
  '합격',
  '불합격',
] as const;
const stage = z.string().trim().min(1).max(32);
export const pipelineSchema = z
  .array(stage)
  .min(3)
  .max(12)
  .refine(
    (values) =>
      new Set(values).size === values.length &&
      values.at(-2) === '합격' &&
      values.at(-1) === '불합격',
  );
const settings = {
  idealCandidate: z.string().trim().max(2000).default(''),
  ownerId: z.uuid().nullable().default(null),
  reviewerId: z.uuid().nullable().default(null),
  stages: pipelineSchema.default([...hiringStages]),
};
const job = z.object({
  ...settings,
  planId: z.uuid().nullable(),
  revision: z.int(),
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  closed: z.boolean(),
  examId: z.uuid().nullable(),
});
const applicant = z.object({
  id: z.uuid(),
  jobId: z.uuid(),
  name: z.string(),
  email: z.string(),
  screeningScore: z.int().nullable().optional(),
  position: z.string().optional(),
  stage,
  inviteId: z.uuid().nullable(),
  revision: z.int(),
});
export const hiringDataSchema = z.object({
  trialExamId: z.uuid().nullable(),
  trials: z.array(
    z.object({
      personId: z.uuid(),
      token: z.uuid(),
      sentAt: z.iso.datetime(),
      startedAt: z.iso.datetime().nullable(),
      submittedAt: z.iso.datetime().nullable(),
      prompt: z.string().nullable(),
      total: z.int().nullable(),
    }),
  ),
  members: z.array(z.object({ id: z.uuid(), name: z.string() })),
  jobs: z.array(job),
  people: z.array(applicant),
  events: z.array(
    z.object({
      personId: z.uuid(),
      author: z.string(),
      message: z.string(),
      at: z.iso.datetime(),
    }),
  ),
  exams: z.array(
    z.object({ id: z.uuid(), name: z.string(), endsOn: z.string() }),
  ),
  invites: z.array(
    z.object({
      id: z.uuid(),
      examId: z.uuid(),
      name: z.string(),
      state: z.enum(['not-started', 'in-progress', 'completed']),
    }),
  ),
});
/** 응시 링크를 만들 수 있는 단계. AI 평가를 지난 지원자를 앞 단계로 되돌리지 않는다. */
export function listInvitableStages(
  stages: readonly string[],
): readonly string[] {
  return stages.slice(0, stages.indexOf('AI 평가') + 1);
}

const jobId = z.uuid();
export const hiringActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('trial'),
    jobId,
    personIds: z.array(z.uuid()).min(1).max(200),
  }),
  z.object({
    type: z.literal('open'),
    ...settings,
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(5000),
    examId: z.uuid().nullable(),
  }),
  z.object({
    type: z.literal('edit'),
    ...settings,
    revision: z.int().nonnegative(),
    jobId,
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(5000),
    previousTitle: z.string().max(120),
    previousDescription: z.string().max(5000),
  }),
  z.object({ type: z.literal('import'), jobId }),
  z.object({
    type: z.literal('invite'),
    jobId,
    personIds: z
      .array(z.uuid())
      .min(1)
      .max(MAX_EXAM_INVITES)
      .refine((ids) => new Set(ids).size === ids.length),
  }),
  z.object({ type: z.literal('close'), jobId, closed: z.boolean() }),
  z.object({ type: z.literal('connect'), jobId, examId: z.uuid() }),
  z.object({
    type: z.literal('add'),
    jobId,
    name: z.string().trim().min(1).max(80),
    email: z.union([z.literal(''), z.email().max(254)]),
  }),
  z.object({
    type: z.literal('update'),
    personId: z.uuid(),
    revision: z.int().nonnegative(),
    stage,
    note: z.string().trim().max(1500),
    inviteId: z.uuid().nullable(),
  }),
]);
export type HiringAction = z.infer<typeof hiringActionSchema>;
export type HiringData = z.infer<typeof hiringDataSchema>;
