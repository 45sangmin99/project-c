import { z } from 'zod';
import { assessmentType } from './generation.js';

// 채점 기준과 모범 답안은 서버에만 두고, 확인한 근거와 본인의 답안 일부만 돌려준다.
export const assessmentCriterion = z
  .strictObject({
    id: z.string().min(1).max(36),
    title: z.string().min(1).max(64),
    source: z.enum(['calculation', 'raon']),
    points: z.int().min(1).max(100),
    score: z.int().min(0).max(100).nullable(),
    detail: z.string().min(1).max(360),
    quote: z.string().min(1).max(180).optional(),
  })
  .refine((row) => row.score === null || row.score <= row.points);
export type AssessmentCriterion = z.infer<typeof assessmentCriterion>;

export const assessmentGradeRequest = z.strictObject({
  retry: z.int().positive().optional(),
});
export type AssessmentGradeRequest = z.infer<typeof assessmentGradeRequest>;

// 제출을 마친 본인 시험에만 선택지와 해설을 제공한다. 객관식에는 배점 필드가 없다.
const option = z.int().min(1).max(4);
const choiceVerdict = z
  .strictObject({
    number: z.int().min(1).max(3),
    prompt: z.string().min(1).max(2200),
    choices: z.array(z.string().min(1).max(2200)).length(4),
    explanation: z.string().min(1).max(8000),
    selected: option.nullable(),
    correct: option,
    verdict: z.enum(['correct', 'incorrect', 'blank']),
  })
  .refine(
    (item) =>
      item.verdict ===
      (item.selected === null
        ? 'blank'
        : item.selected === item.correct
          ? 'correct'
          : 'incorrect'),
  );
export type ChoiceVerdict = z.infer<typeof choiceVerdict>;

export const assessmentReport = z
  .strictObject({
    version: z.literal('sphinx-v1'),
    state: z.enum(['processing', 'partial', 'complete']),
    assessment: assessmentType,
    round: z.int().positive(),
    total: z.int().min(0).max(100).nullable(),
    choices: z.array(choiceVerdict).max(3),
    rows: z.array(assessmentCriterion).max(8),
  })
  .refine(({ rows, state, total, choices, assessment }) => {
    if (!choices.every((v, i) => v.number === i + 1)) return false;
    if (assessment === 'knowledge')
      return (
        choices.length === 3 &&
        rows.length === 0 &&
        total === null &&
        state === 'complete'
      );
    if (choices.length !== (assessment === 'application' ? 1 : 0)) return false;
    const done = rows.every((row) => row.score !== null);
    return (
      new Set(rows.map((row) => row.id)).size === rows.length &&
      rows.reduce((s, row) => s + row.points, 0) === 100 &&
      done === (state === 'complete') &&
      total === (done ? rows.reduce((s, row) => s + (row.score ?? 0), 0) : null)
    );
  });
export type AssessmentReport = z.infer<typeof assessmentReport>;
export const assessmentGradeResult = z.union([
  assessmentReport,
  z.strictObject({ state: z.literal('legacy') }),
]);
export type AssessmentGradeResult = z.infer<typeof assessmentGradeResult>;
