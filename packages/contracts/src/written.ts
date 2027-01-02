import { designSubmission } from './practice-materials.js';
import { z } from 'zod';
import { workspacePath, workspaceProblem } from './workspaces.js';

export const writtenFile =
  /\.(?:[cm]?[jt]sx?|py|java|kt|go|rs|swift|c|cpp|cc|cs|h|rb|php|scala|dart|vue|svelte|html?|css|sql|md|txt|r|ipynb)$/i;
export { writtenPrompt } from './practice-materials.js';
const explanation = z.strictObject({
  answer: z.string().trim().min(1).max(4000),
  file: workspacePath.regex(writtenFile).optional(),
});
export const writtenInput = z.union([
  explanation,
  z.strictObject({ officePrepare: z.literal(true) }),
  z.strictObject({
    design: designSubmission,
    officeConsent: z.string().length(64).optional(),
  }),
]);
export type WrittenInput = z.infer<typeof writtenInput>;
export const writtenQuestion = z.strictObject({
  explore: z.literal(true).optional(),
  question: z.string().trim().min(1).max(600),
  previous: z
    .strictObject({
      question: z.string().max(600),
      reply: z.string().max(2000),
    })
    .optional(),
});
export type WrittenQuestion = z.infer<typeof writtenQuestion>;
export const coachingAction = z.strictObject({
  action: z.enum(['answer', 'select', 'compare', 'review']),
  round: z.int().nonnegative(),
  base: z.int().nonnegative(),
  reply: z.string().trim().min(1).max(2000),
});
export type CoachingAction = z.infer<typeof coachingAction>;
export const writtenReply = z.object({
  reply: z.string().trim().min(1).max(2000),
});
const axes = <T extends z.ZodType>(item: T) =>
  z.strictObject({ 기술: item, 의도: item, 인지: item });
const scores = axes(z.int().min(0).max(100));
const sentence = z.string().trim().min(1).max(180);
export const writtenGrade = z.strictObject({
  scores,
  feedback: axes(sentence),
  summary: sentence,
  next: sentence,
});
// S3 참조는 DB에서만 사용한다. 평가 모델의 출력 규격과 응답에는 포함하지 않는다.
const officeEvidence = z.strictObject({
  criterion: z.string(),
  source: z.string(),
  turn: z.int().nonnegative(),
});
export const officePlan = z.strictObject({
  transcript: z.string().length(64),
  question: z.string(),
  reason: z.string(),
  initial: z
    .array(
      z.strictObject({
        id: z.string(),
        evidence: z.array(officeEvidence).length(2),
        requestHash: z.string().nullable(),
      }),
    )
    .length(3),
});
export type OfficePlan = z.infer<typeof officePlan>;
export const officeReview = z.strictObject({
  version: z.literal('documents-v1'),
  submissionId: z.string().min(1),
  plan: officePlan,
  model: z.literal('sphinx-grade-terra-v1'),
  transcript: z.string().length(64),
  checks: z
    .array(
      z.strictObject({
        id: z.string(),
        title: z.string(),
        points: z.int().positive(),
        evidence: z.array(officeEvidence).length(2),
        requestHash: z.string().nullable(),
        pass: z.boolean(),
        source: z.string(),
        turn: z.int().nonnegative(),
        tip: z.string(),
        good: z.string(),
      }),
    )
    .length(12),
});
export type OfficeReview = z.infer<typeof officeReview>;
export const storedReview = writtenGrade.extend({
  interviewQuestion: z.string().optional(),
  design: designSubmission.optional(),
  office: officeReview.optional(),
  designHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
export const storedGrade = storedReview.transform(
  ({ scores, feedback, summary, next }) => ({
    scores,
    feedback,
    summary,
    next,
  }),
);
export type WrittenGrade = z.infer<typeof writtenGrade>;
export const bestPracticeRanks = z.record(
  workspaceProblem,
  z.object({ rank: z.int().positive(), participants: z.int().positive() }),
);
export const reviewRound = z.object({
  feedback: axes(sentence).optional(),
  attemptId: z.uuid(),
  round: z.int().positive(),
  label: z.string(),
  scores,
  summary: sentence,
  next: sentence,
});
export type ReviewRound = z.infer<typeof reviewRound>;
export const writtenResult = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('written'),
    input: writtenInput.optional(),
    officeEnabled: z.boolean().optional(),
    officeQuestion: z.string().optional(),
    officeToken: z.string().length(64).optional(),
    materialNumber: z.int().positive().optional(),
  }),
  z.object({
    state: z.literal('complete'),
    office: officeReview.optional(),
    design: designSubmission.optional(),
    grade: writtenGrade,
    rounds: z.array(reviewRound).optional(),
    points: z.array(z.object({ label: z.string(), score: z.number() })),
    ranking: z
      .object({
        overall: z.number(),
        participants: z.number(),
        skills: axes(z.number()),
        average: scores,
        retryGain: axes(z.int().min(-100).max(100)).optional(),
      })
      .optional(),
  }),
]);
export type WrittenResult = z.infer<typeof writtenResult>;

export const replayEvidence = z.strictObject({
  effect: z.enum(['improved', 'causedFailure']),
  phrase: z.string().trim().min(1).max(100),
  outcome: z.string().trim().min(1).max(160),
  outcomeTurn: z.int().positive(),
});

export const replayRange = z
  .tuple([z.int().nonnegative(), z.int().positive()])
  .refine(([start, end]) => start < end);

// 인과관계는 리뷰 작성자가 판단하고, 원문과 해설에서 확인된 인용만 화면에 전달한다.
export function resolvePromptHighlight(
  source: { turn: number; prompt: string; mark: string; review: string },
  evidence: z.infer<typeof replayEvidence>,
  reply: string | undefined,
): z.infer<typeof replayRange> | undefined {
  const { effect, phrase, outcome, outcomeTurn } = evidence;
  const allowed = effect === 'improved' ? ['!!', '!'] : ['?!', '??'];
  if (
    !allowed.includes(source.mark) ||
    outcomeTurn < source.turn ||
    !reply?.includes(outcome) ||
    !source.review.includes(phrase)
  )
    return;
  const start = source.prompt.indexOf(phrase);
  if (start < 0 || start !== source.prompt.lastIndexOf(phrase)) return;
  return [start, start + phrase.length];
}

export const replayNotes = z
  .object({
    notes: z
      .array(
        z
          .object({
            turn: z.int().positive(),
            mark: z.enum(['!!', '!', '!?', '✓', '?!', '??']),
            promptHighlight: replayRange.optional(),
            title: z.string().trim().min(1).max(70),
            review: z.string().trim().min(1).max(320),
            retry: z.string().max(320),
          })
          .strict(),
      )
      .max(6),
  })
  .strict();
export type ReplayNotes = z.infer<typeof replayNotes>;
export const attemptReplay = z.object({
  turnReview: z.boolean().optional(),
  interviews: z
    .array(z.object({ question: z.string(), answer: z.string() }))
    .optional(),
  office: officeReview.optional(),
  problemId: workspaceProblem,
  provider: z.string().nullable(),
  model: z.string().nullable(),
  partial: z.boolean(),
  turns: z.array(
    z.object({
      prompt: z.string(),
      reply: z.string(),
      sessionId: z.string().optional(),
      replyAfter: z.int().positive().optional(),
      previousTurn: z.number().int().nonnegative().optional(),
    }),
  ),
  answer: z.string(),
  question: z.string().optional(),
  file: workspacePath,
  grade: writtenGrade,
  notes: replayNotes.shape.notes,
});
export type AttemptReplay = z.infer<typeof attemptReplay>;

export const practiceHistory = z.array(
  z.strictObject({
    attemptId: z.uuid(),
    problemId: workspaceProblem,
    submittedAt: z.iso.datetime(),
    round: z.int().positive(),
    reviewed: z.boolean(),
  }),
);
export type PracticeHistory = z.infer<typeof practiceHistory>;
