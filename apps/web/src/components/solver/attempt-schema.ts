import { z } from 'zod';
import { remoteSchema } from '../../lib/desktop';
import { studioSchema } from './solver';

// 브라우저가 저장하고 /api/attempt가 받는 형식. 한쪽만 바꾸면 답안이 저장되지 않으므로 함께 쓴다.

/** 푸는 중인 풀이 */
export const draftSchema = z.object({
  studio: studioSchema,
  version: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  /** 남은 초. 제한 시간이 없으면 null이다. */
  remaining: z.number().nonnegative().nullable(),
  deadline: z.number().nullable(),
  submitted: z.boolean(),
  remote: remoteSchema.optional(),
});

/** 제출한 풀이 */
export const submissionSchema = z.object({
  submittedAt: z.number(),
  /** 제한 시간이 없으면 null이다. */
  usedSeconds: z.number().nonnegative().nullable(),
  studio: studioSchema,
  /** 제출 후 질문의 답. 아직 답하지 않았으면 null이고, 질문이 없는 문제면 빈 배열이다. */
  answers: z.array(z.string()).nullable(),
  implementation: z
    .object({
      languages: z.array(z.string()),
      missing: z.array(z.string()),
    })
    .optional(),
});
