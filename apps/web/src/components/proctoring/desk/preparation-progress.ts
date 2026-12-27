import {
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

/** 책상을 모두 치웠다고 확인했는지 */
export function hasClearedDesk(found: ProctoringPhotos | null): boolean {
  return found !== null && found.deskClearedAt !== null;
}

/** 책상을 치우고, 찍은 사진의 결과까지 확인했는지 */
export function hasFinishedDesk(found: ProctoringPhotos | null): boolean {
  return hasClearedDesk(found) && getAcceptedId(found, 'desk') !== null;
}

export function hasFinishedPlacement(found: ProctoringPhotos | null): boolean {
  return getAcceptedId(found, 'placement') !== null;
}

/** 배치 사진에서 사람이나 화면을 여러 개 찾아도 하나씩만 고른다. 점수가 높은 것이 앞에 있다. */
export function pickPlacementParts({
  objects,
}: Pick<PhotoCheck, 'objects'>): PhotoCheck['objects'] {
  return placementPartSchema.options.flatMap(
    (part) => objects.find(({ name }) => name === part) ?? [],
  );
}

/** 휴대폰이 자동으로 찾는 것 가운데 배치 사진에서 찾지 못한 것. 손은 응시자가 직접 확인하므로 넣지 않는다. */
export function listMissingParts({
  objects,
}: Pick<PhotoCheck, 'objects'>): DetectedPart[] {
  return detectedPartSchema.options.filter(
    (part) => !objects.some(({ name }) => name === part),
  );
}

/** 모니터와 상반신을 모두 찾아 응시자에게 묻지 않고 넘어갈 수 있는지 */
export function hasFoundAllParts(check: PhotoCheck): boolean {
  return check.status === 'done' && listMissingParts(check).length === 0;
}

/** 다시 찍는 쪽을 먼저 권할지. 모델이 틀릴 수 있으므로 권하기만 하고 넘어가는 것을 막지는 않는다. */
export function shouldRetakePlacement(check: PhotoCheck): boolean {
  return check.status === 'done' && listMissingParts(check).length > 0;
}
