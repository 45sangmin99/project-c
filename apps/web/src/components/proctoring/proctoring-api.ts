import {
  type CreateProctoringSession,
  type EndProctoringSession,
  type ProctoringRecord,
  proctoringRecordSchema,
  type ProctoringSession,
  proctoringSessionSchema,
  type ReserveSegment,
  segmentUploadSchema,
} from '@project-c/contracts';

const BASE_URL = '/api/proctoring';
const TIMEOUT_MS = 15_000;
/** 느린 네트워크에서도 조각 하나는 올릴 수 있는 시간 */
const UPLOAD_TIMEOUT_MS = 60_000;

export class RequestError extends Error {
  constructor(readonly status: number) {
    super(`요청이 실패했습니다: ${status}`);
  }
}

async function send(
  path: string,
  method: 'GET' | 'POST' | 'DELETE' = 'GET',
  body?: unknown,
): Promise<Response> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) {
    throw new RequestError(response.status);
  }
  return response;
}

export async function createSession(
  input: CreateProctoringSession,
): Promise<ProctoringSession> {
  const response = await send('/sessions', 'POST', input);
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

export async function deleteSession(sessionId: string): Promise<void> {
  await send(`/sessions/${sessionId}`, 'DELETE');
}

/** 여러 번 불러도 한 번만 저장된다. */
export async function uploadSegment(
  sessionId: string,
  segment: ReserveSegment,
  video: Blob,
): Promise<void> {
  const path = `/sessions/${sessionId}/segments`;
  const reserved = await send(path, 'POST', segment);
  const { uploadUrl } = segmentUploadSchema.parse(await reserved.json());
  if (uploadUrl === null) {
    return;
  }
  const uploaded = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': segment.mimeType },
    body: video,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!uploaded.ok) {
    // 저장소의 응답 코드는 우리 API의 코드와 뜻이 달라 RequestError로 만들지 않는다.
    throw new Error(`영상을 올리지 못했습니다: ${uploaded.status}`);
  }
  await send(`${path}/${segment.id}/confirm`, 'POST');
}

/** 감독 기록이 없거나 볼 수 없으면 null을 돌려준다. */
export async function findRecord(
  source: RecordSource,
): Promise<ProctoringRecord | null> {
  try {
    const response = await send(
      source.type === 'invite'
        ? `/invites/${encodeURIComponent(source.token)}/record`
        : `/sessions/${source.id}/record`,
    );
    return proctoringRecordSchema.parse(await response.json());
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export type RecordSource =
  | { readonly type: 'invite'; readonly token: string }
  | { readonly type: 'session'; readonly id: string };

export function createVideoUrl(sessionId: string, segmentId: string): string {
  return `${BASE_URL}/sessions/${sessionId}/segments/${segmentId}/video`;
}
