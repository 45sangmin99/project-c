import { z } from 'zod';
import { workspacePath, workspaceProblem } from './workspaces.js';

export const writtenFile =
  /\.(?:[cm]?[jt]sx?|py|java|kt|go|rs|swift|c|cpp|cc|cs|h|rb|php|scala|dart|vue|svelte|html?|css|sql|md|txt|r|ipynb)$/i;
export const writtenPrompt =
  '핵심 기능 하나를 골라 어떻게 구현했는지 설명해 주세요. 어떤 값을 확인하고, 조건에 따라 결과가 어떻게 달라지나요?';
export const writtenInput = z.strictObject({
  answer: z.string().trim().min(1).max(4000),
  file: workspacePath.regex(writtenFile).optional(),
});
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
export type WrittenGrade = z.infer<typeof writtenGrade>;
export const bestPracticeRanks = z.record(
  workspaceProblem,
  z.object({ rank: z.int().positive(), participants: z.int().positive() }),
);
export const practiceProjection = z.object({
  axis: z.enum(['기술', '의도', '인지']),
  gap: z.int().positive(),
  points: z.int().nonnegative(),
  rank: z.int().positive(),
  next: z.int().positive().optional(),
});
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
  z.object({ state: z.literal('written') }),
  z.object({
    state: z.literal('complete'),
    grade: writtenGrade,
    rounds: z.array(reviewRound).optional(),
    points: z.array(z.object({ label: z.string(), score: z.number() })),
    ranking: z
      .object({
        overall: z.number(),
        participants: z.number(),
        skills: axes(z.number()),
        average: scores,
        projection: practiceProjection.optional(),
        retryGain: axes(z.int().min(-100).max(100)).optional(),
      })
      .optional(),
  }),
]);
export type WrittenResult = z.infer<typeof writtenResult>;

export const replayNotes = z
  .object({
    notes: z
      .array(
        z
          .object({
            turn: z.int().positive(),
            mark: z.enum(['!!', '!', '?!', '??']),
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
  problemId: workspaceProblem,
  provider: z.string().nullable(),
  model: z.string().nullable(),
  partial: z.boolean(),
  turns: z.array(z.object({ prompt: z.string(), reply: z.string() })),
  answer: z.string(),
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
