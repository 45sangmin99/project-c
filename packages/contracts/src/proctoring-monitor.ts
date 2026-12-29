import { z } from 'zod';
import { MAX_EXAM_INVITES } from './exams.js';
import {
  proctoringFlagSchema,
  proctoringFlagTypeSchema,
  recordingChannelSchema,
} from './proctoring.js';

const dateTimeSchema = z.iso.datetime();

/** 응시자의 컴퓨터가 시험 중에 이 간격으로 상태를 알린다. 상태가 바뀌면 기다리지 않는다. */
export const COMPUTER_BEAT_MS = 4000;

/** 응시자의 컴퓨터가 알리는 지금 상태 */
export const computerHeartbeatSchema = z.object({
  /** 화면과 웹캠을 모두 녹화하고 있는지 */
  isRecording: z.boolean(),
  /** 웹캠에서 얼굴이 사라져 작업 화면을 가렸는지 */
  isFaceAway: z.boolean(),
});
export type ComputerHeartbeat = z.infer<typeof computerHeartbeatSchema>;

/** 담당자가 현황을 볼 응시자들의 초대 토큰 */
export const watchAttemptsSchema = z.object({
  inviteTokens: z
    .array(z.string().min(1).max(200))
    .min(1)
    .max(MAX_EXAM_INVITES),
});
export type WatchAttempts = z.infer<typeof watchAttemptsSchema>;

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
 * - computer-lost: 컴퓨터의 소식이 끊겼거나 화면이나 웹캠의 녹화가 멈췄다
 * - phone-lost, phone-camera-off: 휴대폰의 소식이 끊겼거나 카메라가 꺼졌다
 * - monitor-added, window-left, no-face: 의심 장면과 뜻이 같다
 */
export const attemptIssueTypeSchema = z.enum([
  'computer-lost',
  'phone-lost',
  'phone-camera-off',
  'monitor-added',
  'window-left',
  'no-face',
]);
export type AttemptIssueType = z.infer<typeof attemptIssueTypeSchema>;

export const attemptIssueSchema = z.object({
  type: attemptIssueTypeSchema,
  /** 언제부터 이어졌는지. 모르면 null이다. */
  since: dateTimeSchema.nullable(),
});
export type AttemptIssue = z.infer<typeof attemptIssueSchema>;

export const lastFlagSchema = proctoringFlagSchema.pick({
  type: true,
  startedAt: true,
  endedAt: true,
});
export type LastFlag = z.infer<typeof lastFlagSchema>;

/** 담당자가 아직 판단하지 않은 의심 장면을 종류마다 하나로 묶은 것 */
export const unjudgedScenesSchema = z.object({
  type: proctoringFlagTypeSchema,
  /** 되풀이한 것을 묶은 장면은 하나씩 센다. */
  count: z.int().positive(),
  /** 판단할 장면의 수. 묶은 장면은 하나로 센다. 전에 계산해 둔 것에는 없고, 그때는 count와 같다. */
  sceneCount: z.int().positive().optional(),
  /** 길이를 모두 더한 것. 되풀이한 사이의 시간은 넣지 않는다. */
  totalMs: z.int().nonnegative(),
  /** 가장 긴 것. 카드에 이때의 모습을 보여 준다. 되풀이한 것이면 시각은 그 가운데 가장 긴 하나의 것이다. */
  longest: proctoringFlagSchema.pick({
    key: true,
    startedAt: true,
    endedAt: true,
  }),
});
export type UnjudgedScenes = z.infer<typeof unjudgedScenesSchema>;

export const monitoredAttemptSchema = z.object({
  inviteToken: z.string(),
  state: monitoredStateSchema,
  startedAt: dateTimeSchema.nullable(),
  endedAt: dateTimeSchema.nullable(),
  /** 급한 순서. 응시 중일 때만 있다. */
  issues: z.array(attemptIssueSchema),
  /** 판단한 것을 포함한 의심 장면의 수 */
  flagCount: z.int().nonnegative(),
  /** 종류마다 하나씩. 영상을 폐기해 더 판단할 수 없으면 비어 있다. */
  unjudgedScenes: z.array(unjudgedScenesSchema),
  /** 영상을 폐기했거나 보관 기간이 지나 더 판단할 수 없는지 */
  areFilesClosed: z.boolean(),
  /** 가장 늦게 시작한 의심 장면 */
  lastFlag: lastFlagSchema.nullable(),
});
export type MonitoredAttempt = z.infer<typeof monitoredAttemptSchema>;

/**
 * 현황판에 이어서 보내는 소식. 한 줄에 하나씩 SSE의 data로 보낸다.
 * - snapshot: 모든 응시자. 처음과 다시 연결했을 때 받는다. 준비 화면을 연 적이 없는 초대는 빠진다
 * - changes: 그 뒤로 바뀐 응시자만
 * - alive: 바뀐 것은 없지만 서버가 계속 확인하고 있다
 */
export const monitorMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.enum(['snapshot', 'changes']),
    attempts: z.array(monitoredAttemptSchema),
    /** 응시자의 상태를 읽은 때의 서버 시각 */
    serverTime: dateTimeSchema,
  }),
  z.object({ type: z.literal('alive'), serverTime: dateTimeSchema }),
]);
export type MonitorMessage = z.infer<typeof monitorMessageSchema>;

/** 어느 순간에 녹화하고 있던 영상과 시작 전 얼굴 사진. 담당자의 카드에 정지 화면으로 보여 준다. */
export const stillsSchema = z.object({
  sessionId: z.uuid(),
  /** 올린 얼굴 사진이 없으면 null이다. */
  facePhotoId: z.uuid().nullable(),
  /** 녹화한 곳마다 많아야 하나 */
  segments: z.array(
    z.object({
      id: z.uuid(),
      channel: recordingChannelSchema,
      /** 조각의 처음부터 그 순간까지 */
      offsetMs: z.int().nonnegative(),
    }),
  ),
});
export type Stills = z.infer<typeof stillsSchema>;

/** 바뀐 것이 없어도 이 간격마다 alive를 보낸다. */
export const MONITOR_ALIVE_MS = 5000;
