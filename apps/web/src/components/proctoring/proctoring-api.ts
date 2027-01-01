import {
  type ComputerConnection,
  computerConnectionSchema,
  type ComputerHeartbeat,
  type CreateProctoringSession,
  type EndProctoringSession,
  type FlagVerdict,
  type LiveDevice,
  phoneConnectionSchema,
  type PhoneHeartbeat,
  type PhonePairing,
  phonePairingSchema,
  type PhoneSession,
  phoneSessionSchema,
  type PhoneStatus,
  type ProctoringEvent,
  type ProctoringRecord,
  proctoringRecordSchema,
  type ProctoringSession,
  proctoringSessionSchema,
  type ReserveSegment,
  segmentUploadSchema,
  type Stills,
  stillsSchema,
  type WatchLive,
  type WatchRoute,
  watchRouteSchema,
} from '@project-c/contracts';
import { announceLocked } from './reviewer/reviewer-lock';

const BASE_URL = '/api/proctoring';
const TIMEOUT_MS = 15_000;
/** 휴대폰의 상태는 금방 다시 물으므로 오래 기다리지 않는다. */
const HEARTBEAT_TIMEOUT_MS = 5000;
/** 느린 네트워크에서도 조각 하나는 올릴 수 있는 시간 */
const UPLOAD_TIMEOUT_MS = 60_000;

export class RequestError extends Error {
  constructor(readonly status: number) {
    super(`요청이 실패했습니다: ${status}`);
  }
}

async function send(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
  options: RequestInit = {},
): Promise<Response> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...options,
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) {
    if (response.status === 401) {
      announceLocked();
    }
    throw new RequestError(response.status);
  }
  return response;
}

/** 담당자가 부른다. 응시자들의 현황을 이어서 받는다. */
export async function openMonitorStream(
  inviteTokens: readonly string[],
  signal: AbortSignal,
): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
  const response = await send(
    '/monitor/stream',
    'POST',
    { inviteTokens },
    { signal },
  );
  if (!response.body) {
    throw new Error('응시 현황을 받을 수 없습니다.');
  }
  return response.body;
}

/** 담당자가 부른다. */
export async function findLiveRoute(sessionId: string): Promise<WatchRoute> {
  const response = await send(`/sessions/${sessionId}/live/route`);
  return watchRouteSchema.parse(await response.json());
}

/** 담당자가 부른다. 연결을 끊으면 응시자의 기기도 영상을 그만 보낸다. */
export async function openLiveWatch(
  sessionId: string,
  watch: WatchLive,
  signal: AbortSignal,
): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
  const response = await send(
    `/sessions/${sessionId}/live/watch`,
    'POST',
    watch,
    { signal },
  );
  if (!response.body) {
    throw new Error('실시간 영상을 받을 수 없습니다.');
  }
  return response.body;
}

/** 응시자의 기기에서 부른다. 휴대폰은 컴퓨터와 다른 쿠키를 쓰므로 주소도 다르다. */
export async function answerLive(
  sessionId: string,
  device: LiveDevice,
  liveId: string,
  answer: string,
): Promise<void> {
  const path = device === 'phone' ? 'phone/live' : 'live';
  await send(`/sessions/${sessionId}/${path}/${liveId}/answer`, 'POST', {
    answer,
  });
}

/** 시험 중인 컴퓨터의 상태를 알리고, 휴대폰의 상태와 담당자의 실시간 보기 요청을 받는다. */
export async function sendComputerHeartbeat(
  sessionId: string,
  heartbeat: ComputerHeartbeat,
): Promise<ComputerConnection> {
  const response = await send(
    `/sessions/${sessionId}/heartbeat`,
    'POST',
    heartbeat,
    { signal: AbortSignal.timeout(HEARTBEAT_TIMEOUT_MS) },
  );
  return computerConnectionSchema.parse(await response.json());
}

export async function createSession(
  input: CreateProctoringSession,
): Promise<ProctoringSession> {
  const response = await send('/sessions', 'POST', input);
  return proctoringSessionSchema.parse(await response.json());
}

export async function findSession(
  sessionId: string,
): Promise<ProctoringSession> {
  const response = await send(`/sessions/${sessionId}`);
  return proctoringSessionSchema.parse(await response.json());
}

export async function startSession(
  sessionId: string,
): Promise<ProctoringSession> {
  const response = await send(`/sessions/${sessionId}/start`, 'POST');
  return proctoringSessionSchema.parse(await response.json());
}

export async function endSession(
  sessionId: string,
  ending: EndProctoringSession,
): Promise<void> {
  await send(`/sessions/${sessionId}/end`, 'POST', ending);
}

/** 벗어난 때와 돌아온 때 같은 ID로 부른다. 여러 번 불러도 한 번만 저장된다. */
export async function sendEvent(
  sessionId: string,
  event: ProctoringEvent,
): Promise<void> {
  // 창을 닫는 순간에 보낸 것도 도착하게 한다.
  await send(`/sessions/${sessionId}/events`, 'POST', event, {
    keepalive: true,
  });
}

/** 담당자가 부른다. 장면이 바뀌어 없어졌으면 404로, 영상을 폐기했으면 410으로 실패한다. */
export async function setFlagVerdict(
  sessionId: string,
  flagKey: string,
  verdict: FlagVerdict,
): Promise<void> {
  await send(
    `/sessions/${sessionId}/flags/${encodeURIComponent(flagKey)}/verdict`,
    'PUT',
    { verdict },
  );
}

/**
 * 담당자가 부른다. 같은 초대로 먼저 시작한 응시까지 영상과 사진을 바로 폐기하고 장면과 판단은 남긴다. 여러 번 불러도 된다.
 * 폐기하기로 적었지만 파일을 다 지우지 못했을 때도 실패한다.
 */
export async function completeReview(sessionId: string): Promise<void> {
  await send(`/sessions/${sessionId}/complete-review`, 'POST');
}

/** 준비만 하고 나갔을 때 부른다. 이미 시작했으면 409로 실패한다. */
export async function cancelPreparation(sessionId: string): Promise<void> {
  await send(`/sessions/${sessionId}/preparation`, 'DELETE');
}

/** 연습을 마쳤을 때 부른다. 기업 시험은 지울 수 없다. */
export async function deleteSession(sessionId: string): Promise<void> {
  await send(`/sessions/${sessionId}`, 'DELETE');
}

/** 새로 만들면 앞서 만든 토큰은 쓸 수 없다. */
export async function createPhonePairing(
  sessionId: string,
): Promise<PhonePairing> {
  const response = await send(`/sessions/${sessionId}/phone/pairing`, 'POST');
  return phonePairingSchema.parse(await response.json());
}

export async function findPhoneStatus(sessionId: string): Promise<PhoneStatus> {
  const response = await send(`/sessions/${sessionId}/phone`);
  return phoneConnectionSchema.parse(await response.json()).status;
}

/** 휴대폰에서 부른다. 토큰은 한 번만 쓸 수 있다. */
export async function connectPhone(token: string): Promise<ProctoringSession> {
  const response = await send('/phone/connect', 'POST', { token });
  return proctoringSessionSchema.parse(await response.json());
}

/** 휴대폰에서 부른다. */
export async function sendPhoneHeartbeat(
  sessionId: string,
  heartbeat: PhoneHeartbeat,
): Promise<PhoneSession> {
  const response = await send(
    `/sessions/${sessionId}/phone/heartbeat`,
    'POST',
    heartbeat,
    {
      signal: AbortSignal.timeout(HEARTBEAT_TIMEOUT_MS),
      // 다른 앱으로 넘어가는 순간에 보낸 것도 도착하게 한다.
      keepalive: true,
    },
  );
  return phoneSessionSchema.parse(await response.json());
}

/** 여러 번 불러도 한 번만 저장된다. */
export async function uploadSegment(
  sessionId: string,
  segment: ReserveSegment,
  video: Blob,
): Promise<void> {
  // 휴대폰은 컴퓨터와 다른 쿠키를 쓰므로 주소도 다르다.
  const path =
    segment.channel === 'phone'
      ? `/sessions/${sessionId}/phone/segments`
      : `/sessions/${sessionId}/segments`;
  const reserved = await send(path, 'POST', segment);
  const { uploadUrl } = segmentUploadSchema.parse(await reserved.json());
  if (uploadUrl === null) {
    return;
  }
  const uploaded = await fetch(uploadUrl, {
    method: 'PUT',
    // 이미 올린 파일을 바꾸지 못하도록 서버가 이 헤더까지 서명한다.
    headers: { 'content-type': segment.mimeType, 'if-none-match': '*' },
    body: video,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  // 412는 지난번에 올렸지만 응답을 받지 못한 것이다. 파일이 온전한지는 서버가 확인한다.
  if (!uploaded.ok && uploaded.status !== 412) {
    // 저장소의 응답 코드는 우리 API의 코드와 뜻이 달라 RequestError로 만들지 않는다.
    throw new Error(`영상을 올리지 못했습니다: ${uploaded.status}`);
  }
  await send(`${path}/${segment.id}/confirm`, 'POST');
}

/** 담당자가 부른다. 감독 기록이 없거나 볼 수 없으면 null을 돌려준다. */
export async function findRecord(
  inviteToken: string,
): Promise<ProctoringRecord | null> {
  try {
    const response = await send(
      `/invites/${encodeURIComponent(inviteToken)}/record`,
    );
    return proctoringRecordSchema.parse(await response.json());
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/** 담당자가 부른다. 그 순간의 정지 화면에 쓸 파일을 찾는다. */
export async function findStills(
  inviteToken: string,
  at: string,
): Promise<Stills> {
  const response = await send(
    `/invites/${encodeURIComponent(inviteToken)}/stills?${new URLSearchParams({ at })}`,
  );
  return stillsSchema.parse(await response.json());
}

/** 담당자의 카드에만 쓴다. 재생할 때는 createVideoUrl을 쓴다. */
export function createStillUrl(sessionId: string, segmentId: string): string {
  return `${BASE_URL}/sessions/${sessionId}/segments/${segmentId}/still`;
}

export function createVideoUrl(sessionId: string, segmentId: string): string {
  return `${BASE_URL}/sessions/${sessionId}/segments/${segmentId}/video`;
}
