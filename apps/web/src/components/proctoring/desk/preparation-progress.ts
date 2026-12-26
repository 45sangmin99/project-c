import {
  deskItemSchema,
  type DetectedPart,
  detectedPartSchema,
  type PhotoCheck,
  type PhotoKind,
  placementPartSchema,
  type ProctoringPhoto,
  type ProctoringPhotos,
} from '@project-c/contracts';

/** 서버에 있는 것으로 어디까지 준비했는지 계산한다. 새로고침하거나 휴대폰을 바꿔도 이어진다. */

export function findPhoto(
  found: ProctoringPhotos | null,
  kind: PhotoKind,
): ProctoringPhoto | undefined {
  return found?.photos.find((photo) => photo.kind === kind);
}

/** 응시자가 확인하고 넘어간 사진의 ID. 없으면 null이다. */
export function getAcceptedId(
  found: ProctoringPhotos | null,
  kind: 'desk' | 'placement',
): string | null {
  const photo = findPhoto(found, kind);
  return photo && photo.acceptedAt !== null ? photo.id : null;
}

export function hasFinishedChecklist(found: ProctoringPhotos | null): boolean {
  return deskItemSchema.options.every((item) =>
    found?.clearedItems.includes(item),
  );
}

/** 체크리스트, 주변 영상, 책상 사진을 모두 마쳤는지 */
export function hasFinishedDesk(found: ProctoringPhotos | null): boolean {
  return (
    hasFinishedChecklist(found) &&
    findPhoto(found, 'surroundings') !== undefined &&
    getAcceptedId(found, 'desk') !== null
  );
}

export function hasFinishedPlacement(found: ProctoringPhotos | null): boolean {
  return getAcceptedId(found, 'placement') !== null;
}

export function isChecking(check: PhotoCheck | null | undefined): boolean {
  return check?.status === 'waiting' || check?.status === 'checking';
}

/** 서버가 사진을 확인하는 동안 무엇을 기다리는지 알린다. */
export function describeChecking({
  status,
  aheadCount,
}: Pick<PhotoCheck, 'status' | 'aheadCount'>): string {
  return status === 'waiting' && aheadCount > 0
    ? `앞에 있는 사진 ${aheadCount}장을 먼저 확인하고 있습니다. 길어도 30초 안에 넘어갑니다.`
    : '사진에서 물건을 찾고 있습니다. 보통 몇 초 걸리고, 길어도 30초 안에 넘어갑니다.';
}

/** 배치 사진에서 사람이나 화면을 여러 개 찾아도 하나씩만 고른다. 점수가 높은 것이 앞에 있다. */
export function pickPlacementParts({
  objects,
}: Pick<PhotoCheck, 'objects'>): PhotoCheck['objects'] {
  return placementPartSchema.options.flatMap(
    (part) => objects.find(({ name }) => name === part) ?? [],
  );
}

/** 서버가 자동으로 찾는 것 가운데 배치 사진에서 찾지 못한 것. 손은 응시자가 직접 확인하므로 넣지 않는다. */
export function listMissingParts({
  objects,
}: Pick<PhotoCheck, 'objects'>): DetectedPart[] {
  return detectedPartSchema.options.filter(
    (part) => !objects.some(({ name }) => name === part),
  );
}

/** 다시 찍는 쪽을 먼저 권할지. 모델이 틀릴 수 있으므로 권하기만 하고 넘어가는 것을 막지는 않는다. */
export function shouldRetakePlacement(check: PhotoCheck): boolean {
  return (
    check.status === 'unreadable' ||
    (check.status === 'done' && listMissingParts(check).length > 0)
  );
}
