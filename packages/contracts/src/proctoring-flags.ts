import { z } from 'zod';
import { recordingChannelSchema } from './proctoring.js';

const dateTimeSchema = z.iso.datetime();

/** 브라우저만 알 수 있는 사건 */
export const proctoringEventSchema = z.object({
  id: z.uuid(),
  type: z.enum(['window-left', 'monitor-added']),
  startedAt: dateTimeSchema,
  /** 아직 이어지고 있으면 null이다. */
  endedAt: dateTimeSchema.nullable(),
});
export type ProctoringEvent = z.infer<typeof proctoringEventSchema>;

export const flagVerdictSchema = z.enum(['ok', 'suspicious']);
export type FlagVerdict = z.infer<typeof flagVerdictSchema>;

export const proctoringFlagSchema = z.object({
  /** 종류와 시작 시각으로 만든 이름. 담당자의 판단이 이 값을 가리킨다. */
  key: z.string(),
  type: z.enum([
    'window-left',
    'monitor-added',
    'no-face',
    'multiple-faces',
    'recording-gap',
  ]),
  /** 녹화가 끊긴 장면에만 있다. */
  channel: recordingChannelSchema.nullable(),
  startedAt: dateTimeSchema,
  endedAt: dateTimeSchema,
  /** 담당자가 아직 보지 않았으면 null이다. */
  verdict: flagVerdictSchema.nullable(),
});
export type ProctoringFlag = z.infer<typeof proctoringFlagSchema>;

export const setFlagVerdictSchema = z.object({ verdict: flagVerdictSchema });
export type SetFlagVerdict = z.infer<typeof setFlagVerdictSchema>;
