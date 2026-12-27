import {
  computerPhotoKindSchema,
  type DeskItem,
  type FaceMatch,
  type FoundObject,
  phoneFacePhotosSchema,
  type PhotoKind,
  photoUploadSchema,
  type ProctoringPhotos,
  proctoringPhotosSchema,
  type ReservePhoto,
} from '@project-c/contracts';
import { RequestError } from '../proctoring-api';
import { announceLocked } from '../reviewer/reviewer-lock';

const BASE_URL = '/api/proctoring';
const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

async function send(
  path: string,
  method: 'GET' | 'POST' | 'PUT' = 'GET',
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
    if (response.status === 401) {
      announceLocked();
    }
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
  /** JPEG 사진. surroundings만 영상이다. */
  readonly image: Blob;
  /** 휴대폰이 desk나 placement에서 찾은 것. 확인하지 못했으면 null이다. */
  readonly foundObjects?: readonly FoundObject[] | null;
  /** 휴대폰이 id-card를 얼굴 사진과 비교한 결과. 비교하지 못했으면 null이다. */
  readonly faceMatch?: FaceMatch | null;
}

/** 부를 때마다 새 사진으로 올리고 그 ID를 돌려준다. 서버는 종류마다 마지막 것만 남긴다. */
export async function uploadPhoto({
  device,
  sessionId,
  kind,
  image,
  foundObjects = null,
  faceMatch = null,
}: PhotoToUpload): Promise<string> {
  const path = getPhotosPath(device, sessionId);
  const photo: ReservePhoto = {
    id: crypto.randomUUID(),
    kind,
    mimeType: getMimeType(image),
    byteSize: image.size,
  };
  const reserved = await send(
    path,
    'POST',
    device === 'phone' ? { ...photo, foundObjects, faceMatch } : photo,
  );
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
  return photo.id;
}

interface FacePhotoFiles {
  /** 정면 얼굴 사진의 ID */
  readonly id: string;
  readonly images: readonly Blob[];
}

/** 휴대폰에서 부른다. 컴퓨터에서 찍은 얼굴 사진을 모두 받는다. 아직 찍지 않았으면 null이다. */
export async function findFacePhotos(
  sessionId: string,
): Promise<FacePhotoFiles | null> {
  const response = await send(`/sessions/${sessionId}/phone/face-photos`);
  const { found } = phoneFacePhotosSchema.parse(await response.json());
  return (
    found && {
      id: found.id,
      images: await Promise.all(found.urls.map(downloadPhoto)),
    }
  );
}

/** 컴퓨터에서 부른다. 시작하기 전에 이 컴퓨터에서 찍은 얼굴 사진을 받는다. 찍지 않았으면 비어 있다. */
export async function findOwnFacePhotos(sessionId: string): Promise<Blob[]> {
  const { photos } = await findPhotos('computer', sessionId);
  return await Promise.all(
    photos
      .filter(({ kind }) => computerPhotoKindSchema.safeParse(kind).success)
      .map(({ id }) => downloadPhoto(createPhotoUrl(sessionId, id))),
  );
}

async function downloadPhoto(url: string): Promise<Blob> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`얼굴 사진을 받지 못했습니다: ${response.status}`);
  }
  return await response.blob();
}

/** 녹화한 영상의 형식에는 코덱이 함께 적혀 있다. 예: video/webm;codecs=vp9 */
function getMimeType({ type }: Blob): ReservePhoto['mimeType'] {
  if (type.startsWith('video/mp4')) {
    return 'video/mp4';
  }
  return type.startsWith('video/') ? 'video/webm' : 'image/jpeg';
}

/** 책상이나 배치 사진을 확인하고 넘어간다. 답하지 않은 물건이 있거나 그사이에 다시 찍었으면 실패한다. */
export async function acceptPhoto(
  device: PhotoDevice,
  sessionId: string,
  photoId: string,
  dismissedIndexes: readonly number[] = [],
): Promise<void> {
  const path = `${getPhotosPath(device, sessionId)}/${photoId}/accept`;
  await send(path, 'POST', { dismissedIndexes });
}

/** 휴대폰에서 부른다. 치웠다고 확인한 물건을 적는다. */
export async function saveChecklist(
  sessionId: string,
  clearedItems: readonly DeskItem[],
): Promise<void> {
  await send(`/sessions/${sessionId}/phone/desk-checklist`, 'PUT', {
    clearedItems,
  });
}

/** 컴퓨터에서 부른다. 세워 둔 휴대폰이 배치 사진을 찍는다. */
export async function requestPlacementShot(sessionId: string): Promise<void> {
  await send(`/sessions/${sessionId}/phone/placement-shot`, 'POST');
}
