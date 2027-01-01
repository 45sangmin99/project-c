import { z } from 'zod';
import {
  assessmentSchema,
  attemptSchema,
  criterionResultSchema,
  generatedProblemSchema,
  publishedAssessmentSchema,
  traceSchema,
  type Assessment,
} from './assessment.js';

export const reviewRecordSchema = z.object({
  attemptId: z.string(),
  updatedAt: z.iso.datetime(),
  results: attemptSchema.shape.results,
});
export const assessmentWorkspaceSchema = z.object({
  assessments: z.array(assessmentSchema),
  attempts: z.array(attemptSchema),
  reviews: z.array(reviewRecordSchema),
});
export const assessmentDataSchema = assessmentWorkspaceSchema.extend({
  invites: z.record(z.uuid(), z.string()),
  revisions: z.record(z.uuid(), z.int().nonnegative()),
  owners: z.record(z.uuid(), z.uuid()),
  /** 동의를 철회해 기록을 지운 지원자 */
  withdrawn: z.array(z.uuid()),
});
export type AssessmentData = z.infer<typeof assessmentDataSchema>;

export const saveAssessmentSchema = z
  .strictObject({
    organizationId: z.uuid(),
    openingId: z.uuid().optional(),
    revision: z.int().nonnegative(),
    assessment: z.union([
      assessmentSchema.extend({ status: z.literal('draft') }),
      publishedAssessmentSchema,
    ]),
  })
  .refine(
    ({ assessment }) =>
      z.uuid().safeParse(assessment.id).success &&
      assessment.status !== 'closed' &&
      assessment.timeLimitMinutes <= 1440 &&
      assessment.applicants.length <= 500 &&
      assessment.applicants.every((person) => person.name.length <= 200) &&
      assessment.problems.length <= 20,
    '평가 ID, 제한 시간, 인원 또는 문제 수를 확인해 주세요.',
  );
export type SaveAssessment = z.infer<typeof saveAssessmentSchema>;

export const reviewAssessmentSchema = z.strictObject({
  revision: z.int().nonnegative(),
  result: criterionResultSchema,
});
export type ReviewAssessment = z.infer<typeof reviewAssessmentSchema>;

export const trialExamSchema = assessmentSchema
  .pick({
    id: true,
    version: true,
    title: true,
    jobRole: true,
    timeLimitMinutes: true,
    deadline: true,
    tools: true,
  })
  .extend({
    problems: z
      .array(
        generatedProblemSchema
          .pick({
            id: true,
            title: true,
            scenario: true,
            instructions: true,
            resources: true,
            deliverables: true,
          })
          .extend({ requirements: z.array(z.string()) }),
      )
      .min(1),
  });
export type TrialExam = z.infer<typeof trialExamSchema>;
export const examSessionSchema = z.object({
  exam: trialExamSchema,
  attempt: attemptSchema,
});
export type ExamSession = z.infer<typeof examSessionSchema>;
export const sendWorkSchema = z.strictObject({
  offset: z.int().nonnegative(),
  traces: z.array(traceSchema).max(200),
  finish: z.boolean(),
});
export type SendWork = z.infer<typeof sendWorkSchema>;
export const workReceiptSchema = z.object({
  count: z.int().nonnegative(),
  completed: z.boolean(),
  reload: z.boolean(),
});
export type WorkReceipt = z.infer<typeof workReceiptSchema>;

export function isGeneratedExam(problemId: string): boolean {
  return (
    problemId.startsWith('assessment-') &&
    z.uuid().safeParse(problemId.slice('assessment-'.length)).success
  );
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
    tools: assessment.tools,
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
