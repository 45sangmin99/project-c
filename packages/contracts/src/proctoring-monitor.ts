import { z } from 'zod';
import { proctoringFlagSchema } from './proctoring.js';

const dateTimeSchema = z.iso.datetime();

/** 담당자가 현황을 볼 응시자들의 초대 토큰 */
export const findMonitoredAttemptsSchema = z.object({
  inviteTokens: z.array(z.string().min(1).max(200)).min(1).max(200),
});
export type FindMonitoredAttempts = z.infer<typeof findMonitoredAttemptsSchema>;

/**
 * - preparing: 준비 화면을 열고 아직 시작하지 않았다
 * - in-progress: 응시하고 있다
 * - left: 끝내지 않았지만 30분 동안 소식이 없다
 * - ended: 끝냈다
 */
export const monitoredStateSchema = z.enum([
  'preparing',
  'in-progress',
  'left',
  'ended',
]);
export type MonitoredState = z.infer<typeof monitoredStateSchema>;

/**
 * 응시 중에 지금 이어지고 있는 문제
 * - computer-lost: 화면이나 웹캠의 영상이 오지 않는다
 * - phone-lost, phone-camera-off: 휴대폰의 소식이 끊겼거나 카메라가 꺼졌다
 * - monitor-added, window-left, no-face: 의심 장면과 뜻이 같다
 */
export const attemptIssueSchema = z.enum([
  'computer-lost',
  'phone-lost',
  'phone-camera-off',
  'monitor-added',
  'window-left',
  'no-face',
]);
export type AttemptIssue = z.infer<typeof attemptIssueSchema>;

export const monitoredAttemptSchema = z.object({
  inviteToken: z.string(),
  state: monitoredStateSchema,
  startedAt: dateTimeSchema.nullable(),
  endedAt: dateTimeSchema.nullable(),
  /** 응시 중일 때만 있다. */
  issues: z.array(attemptIssueSchema),
  flagCount: z.int().nonnegative(),
  /** 가장 늦게 시작한 의심 장면 */
  lastFlag: proctoringFlagSchema
    .pick({ type: true, startedAt: true, endedAt: true })
    .nullable(),
});
export type MonitoredAttempt = z.infer<typeof monitoredAttemptSchema>;

export const monitoredAttemptsSchema = z.object({
  /** 준비 화면을 연 적이 없는 초대는 빠진다. 순서는 정해져 있지 않다. */
  attempts: z.array(monitoredAttemptSchema),
  /** 응답을 만든 때의 서버 시각 */
  serverTime: dateTimeSchema,
});
export type MonitoredAttempts = z.infer<typeof monitoredAttemptsSchema>;
