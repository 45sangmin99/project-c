import { z } from 'zod';
import { liveRequestSchema } from './proctoring-live.js';
import { proctoringSessionSchema, reserveSegmentSchema } from './proctoring.js';

/** QR 코드에 넣는 일회용 토큰 */
const pairingTokenSchema = z.string().min(1).max(200);

export const phonePairingSchema = z.object({
  token: pairingTokenSchema,
  /** 컴퓨터의 시계가 틀려도 되도록 만료 시각 대신 남은 시간을 보낸다. */
  lifetimeMs: z.int().positive(),
});
export type PhonePairing = z.infer<typeof phonePairingSchema>;

export const connectPhoneSchema = z.object({ token: pairingTokenSchema });
export type ConnectPhone = z.infer<typeof connectPhoneSchema>;

export const phoneHeartbeatSchema = z.object({
  /** 촬영하고 있거나, 끝난 뒤에 남은 영상을 보내고 있는지 */
  isActive: z.boolean(),
});
export type PhoneHeartbeat = z.infer<typeof phoneHeartbeatSchema>;

/** 휴대폰이 소식을 보낼 때마다 받는 감독 상태 */
export const phoneSessionSchema = proctoringSessionSchema.extend({
  /** 컴퓨터에서 배치 사진을 찍으라고 조금 전에 눌렀으면 그 요청의 ID. 새 ID를 받을 때마다 한 장을 찍는다. */
  placementShotId: z.uuid().nullable(),
  /** 담당자가 실시간으로 보고 있지 않으면 null이다. */
  live: liveRequestSchema.nullable(),
});
export type PhoneSession = z.infer<typeof phoneSessionSchema>;

/**
 * - unpaired: 연결한 적이 없다
 * - camera-off: 연결했지만 카메라가 꺼져 있다
 * - active: 촬영하고 있거나 남은 영상을 보내고 있다
 * - lost: 촬영하다가 소식이 끊겼다
 */
export const phoneStatusSchema = z.enum([
  'unpaired',
  'camera-off',
  'active',
  'lost',
]);
export type PhoneStatus = z.infer<typeof phoneStatusSchema>;

export const phoneConnectionSchema = z.object({ status: phoneStatusSchema });
export type PhoneConnection = z.infer<typeof phoneConnectionSchema>;

/** 시험 중인 컴퓨터가 상태를 알릴 때마다 받는 것 */
export const computerConnectionSchema = phoneConnectionSchema.extend({
  /** 담당자가 실시간으로 보고 있지 않으면 null이다. */
  live: liveRequestSchema.nullable(),
});
export type ComputerConnection = z.infer<typeof computerConnectionSchema>;

export const reservePhoneSegmentSchema = reserveSegmentSchema.extend({
  channel: z.literal('phone'),
});
export type ReservePhoneSegment = z.infer<typeof reservePhoneSegmentSchema>;
