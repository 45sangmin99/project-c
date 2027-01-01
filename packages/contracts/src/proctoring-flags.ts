import { z } from 'zod';
import { flagVerdictSchema, proctoringFlagTypeSchema } from './proctoring.js';

const dateTimeSchema = z.iso.datetime();

/**
 * 한 번에 이보다 길어야 의심 장면이다. 응시자 화면의 알림과 서버의 계산이 함께 쓴다.
 * 이보다 짧아도 여러 번 되풀이하면 서버가 한 장면으로 묶는다.
 */
export const MAX_WINDOW_LEFT_MS = 3000;
export const MAX_NO_FACE_MS = 5000;
export const MAX_MULTIPLE_FACES_MS = 3000;
export const MAX_HEAD_TURNED_MS = 3000;

/**
 * 고개가 그 사람의 정면에서 이보다 많이 돌아가야 옆을 본 것이다. 공개 사진(Head Pose Image Database) 15명에서 45도를
 * 돌린 사진의 95%, 15도를 돌린 사진의 1%가 넘었다. 실제 웹캠으로 잰 값이 아니다.
 */
export const MIN_TURNED_DEGREES = 30;
/** 웹캠이 화면의 옆에 있을 수 있어, 그 사람의 정면은 이 시간 동안 잰 각도의 중간값으로 본다. */
export const FRONT_WINDOW_MS = 10 * 60 * 1000;
/**
 * 정면으로 볼 수 있는 가장 큰 각도. 내내 옆을 봐서 옆이 정면이 되는 것을 막는다. MIN_TURNED_DEGREES보다 작으므로
 * 웹캠을 똑바로 보는 것은 언제나 옆을 본 것이 아니다.
 */
export const MAX_FRONT_DEGREES = 20;

/**
 * 두 얼굴이 이만큼부터 비슷하면 같은 사람일 수 있다고 본다. OpenCV의 예제가 쓰는 값이고, 한국 신분증으로 잰 값이
 * 아니다. 이 값으로 응시를 막지 않는다.
 */
export const MIN_SAME_PERSON_SIMILARITY = 0.363;
/**
 * 시험 중에는 이만큼 이어서 다르게 보여야 의심 장면이다. 한 번만 보면 각도나 조명 때문에 본인도 다르게 보일 수 있다.
 */
export const MIN_DIFFERENT_FACE_COUNT = 3;
/** 이보다 오래 비교하지 못했으면 앞뒤를 이어서 보지 않는다. */
export const MAX_FACE_COMPARE_GAP_MS = 60_000;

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
