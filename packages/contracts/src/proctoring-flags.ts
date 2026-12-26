import { z } from 'zod';
import {
  flagVerdictSchema,
  proctoringFlagSchema,
  proctoringFlagTypeSchema,
} from './proctoring.js';

const dateTimeSchema = z.iso.datetime();

/** 이보다 길어야 의심 장면이다. 응시자 화면의 알림과 서버의 계산이 함께 쓴다. */
export const MAX_WINDOW_LEFT_MS = 3000;

export const proctoringEventTypeSchema = z.enum([
  'window-left',
  'monitor-added',
]);
export type ProctoringEventType = z.infer<typeof proctoringEventTypeSchema>;

/** 브라우저만 알 수 있는 사건 */
export const proctoringEventSchema = z
  .object({
    id: z.uuid(),
    type: proctoringEventTypeSchema,
    startedAt: dateTimeSchema,
    /** 아직 이어지고 있으면 null이다. */
    endedAt: dateTimeSchema.nullable(),
  })
  .refine(
    ({ startedAt, endedAt }) =>
      endedAt === null || Date.parse(endedAt) >= Date.parse(startedAt),
    { message: '끝난 시각은 시작한 시각보다 빠를 수 없다' },
  );
export type ProctoringEvent = z.infer<typeof proctoringEventSchema>;

export const setFlagVerdictSchema = z.object({ verdict: flagVerdictSchema });
export type SetFlagVerdict = z.infer<typeof setFlagVerdictSchema>;

/** 응시 중에 웹캠에서 찾아 응시자에게 알릴 장면 */
export const faceFlagsSchema = z.object({
  flags: z.array(proctoringFlagSchema),
});
export type FaceFlags = z.infer<typeof faceFlagsSchema>;

/** 담당자가 판단한 장면 가운데 “문제 없음”의 비율 */
export const falsePositiveRateSchema = z.object({
  type: proctoringFlagTypeSchema,
  judgedCount: z.int().nonnegative(),
  okCount: z.int().nonnegative(),
  /** 판단한 장면이 없으면 null이다. */
  rate: z.number().min(0).max(1).nullable(),
});
export type FalsePositiveRate = z.infer<typeof falsePositiveRateSchema>;

export const falsePositiveRatesSchema = z.object({
  /** 종류마다 하나씩 있다. */
  rates: z.array(falsePositiveRateSchema),
});
export type FalsePositiveRates = z.infer<typeof falsePositiveRatesSchema>;
