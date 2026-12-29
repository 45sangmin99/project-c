import { z } from 'zod';

/** 담당자가 실시간으로 보는 동안 서버가 이 간격으로 소식을 보낸다. 오지 않으면 끊긴 것으로 본다. */
export const LIVE_ALIVE_MS = 5000;

/** 응시자의 컴퓨터와 휴대폰은 따로 연결한다. 한쪽이 끊겨도 다른 쪽은 이어진다. */
export const liveDeviceSchema = z.enum(['computer', 'phone']);
export type LiveDevice = z.infer<typeof liveDeviceSchema>;

/** WebRTC의 연결 정보. 주소를 모두 모은 다음 한 번에 보낸다. */
const sessionDescriptionSchema = z.string().min(1).max(60_000);

export const liveRouteSchema = z.object({
  iceServers: z.array(
    z.object({
      urls: z.array(z.string()).min(1),
      username: z.string().optional(),
      credential: z.string().optional(),
    }),
  ),
  /** relay면 TURN 서버만 거친다. 응시자와 담당자에게 서로의 IP 주소가 드러나지 않는다. */
  iceTransportPolicy: z.enum(['all', 'relay']),
});
export type LiveRoute = z.infer<typeof liveRouteSchema>;

/** 담당자가 연결하기 전에 받는 것 */
export const watchRouteSchema = liveRouteSchema.extend({
  /** 응답을 만든 때의 서버 시각. 받은 영상이 시험의 언제인지 맞추는 데 쓴다. */
  serverTime: z.iso.datetime(),
});
export type WatchRoute = z.infer<typeof watchRouteSchema>;

export const watchLiveSchema = z.object({
  device: liveDeviceSchema,
  offer: sessionDescriptionSchema,
});
export type WatchLive = z.infer<typeof watchLiveSchema>;

/** 응시자의 기기가 상태를 알릴 때 받는, 담당자의 실시간 보기 요청 */
export const liveRequestSchema = z.object({
  id: z.uuid(),
  /** 이미 답했으면 null이다. 요청이 남아 있으면 담당자가 아직 보고 있는 것이다. */
  offer: sessionDescriptionSchema.nullable(),
  route: liveRouteSchema,
});
export type LiveRequest = z.infer<typeof liveRequestSchema>;

export const answerLiveSchema = z.object({ answer: sessionDescriptionSchema });
export type AnswerLive = z.infer<typeof answerLiveSchema>;

/** 담당자가 이어서 받는 소식 */
export const liveMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('alive') }),
  z.object({ type: z.literal('answer'), answer: sessionDescriptionSchema }),
]);
export type LiveMessage = z.infer<typeof liveMessageSchema>;
