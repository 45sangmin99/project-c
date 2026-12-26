import {
  type PhotoKind,
  photoUploadSchema,
  type ProctoringPhotos,
  proctoringPhotosSchema,
  type ReservePhoto,
} from '@project-c/contracts';
import { RequestError } from '../proctoring-api';

const BASE_URL = '/api/proctoring';
const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

async function send(
  path: string,
  method: 'GET' | 'POST' = 'GET',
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

async function readPhotos(path: string): Promise<ProctoringPhotos> {
  const response = await send(path);
  return proctoringPhotosSchema.parse(await response.json());
}

/** 휴대폰은 컴퓨터와 다른 쿠키를 쓰므로 주소도 다르다. */
export type PhotoDevice = 'computer' | 'phone';

function getPhotosPath(device: PhotoDevice, sessionId: string): string {
  return device === 'phone'
    ? `/sessions/${sessionId}/phone/photos`
    : `/sessions/${sessionId}/photos`;
}

/** 이 감독에 올린 사진의 목록 */
export function findPhotos(
  device: PhotoDevice,
  sessionId: string,
): Promise<ProctoringPhotos> {
  return readPhotos(getPhotosPath(device, sessionId));
}

/** 담당자가 부른다. 시작한 감독이 없거나 볼 수 없으면 null을 돌려준다. */
export async function findPhotosByInvite(
  inviteToken: string,
): Promise<ProctoringPhotos | null> {
  try {
    return await readPhotos(
      `/invites/${encodeURIComponent(inviteToken)}/photos`,
    );
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export function createPhotoUrl(sessionId: string, photoId: string): string {
  return `${BASE_URL}/sessions/${sessionId}/photos/${photoId}/image`;
}

interface PhotoToUpload {
  readonly device: PhotoDevice;
  readonly sessionId: string;
  readonly kind: PhotoKind;
  readonly image: Blob;
}

/** 부를 때마다 새 사진으로 올린다. 서버는 종류마다 마지막 것만 남긴다. */
export async function uploadPhoto({
  device,
  sessionId,
  kind,
  image,
}: PhotoToUpload): Promise<void> {
  const path = getPhotosPath(device, sessionId);
  const photo: ReservePhoto = {
    id: crypto.randomUUID(),
    kind,
    mimeType: 'image/jpeg',
    byteSize: image.size,
  };
  const reserved = await send(path, 'POST', photo);
  const { uploadUrl } = photoUploadSchema.parse(await reserved.json());
  if (uploadUrl !== null) {
    const uploaded = await fetch(uploadUrl, {
      method: 'PUT',
      // 이미 올린 파일을 바꾸지 못하도록 서버가 이 헤더까지 서명한다.
      headers: { 'content-type': photo.mimeType, 'if-none-match': '*' },
      body: image,
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
    // 412는 이미 올라가 있다는 뜻이다. 파일이 온전한지는 서버가 확인한다.
    if (!uploaded.ok && uploaded.status !== 412) {
      throw new Error(`사진을 올리지 못했습니다: ${uploaded.status}`);
    }
  }
  await send(`${path}/${photo.id}/confirm`, 'POST');
}
