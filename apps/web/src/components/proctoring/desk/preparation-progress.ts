import {
  type CheckedPhotoKind,
  clutterNameSchema,
  type DetectedPart,
  detectedPartSchema,
  type FoundObject,
  type PhotoCheck,
  type PhotoKind,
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

/** 휴대폰이 결과를 보고 넘어간 사진의 ID. 없으면 null이다. */
export function getAcceptedId(
  found: ProctoringPhotos | null,
  kind: CheckedPhotoKind,
): string | null {
  const photo = findPhoto(found, kind);
  return photo && photo.acceptedAt !== null ? photo.id : null;
}

/** 책상을 모두 치웠다고 확인했는지 */
export function hasClearedDesk(found: ProctoringPhotos | null): boolean {
  return found !== null && found.deskClearedAt !== null;
}

/** 책상을 치우고 사진까지 찍었는지 */
export function hasFinishedDesk(found: ProctoringPhotos | null): boolean {
  return hasClearedDesk(found) && getAcceptedId(found, 'desk') !== null;
}

/** 주변 영상은 기업 시험에서만 찍는다. */
export function hasFinishedSurroundings(
  found: ProctoringPhotos | null,
): boolean {
  return getAcceptedId(found, 'surroundings') !== null;
}

export function hasFinishedPlacement(found: ProctoringPhotos | null): boolean {
  return getAcceptedId(found, 'placement') !== null;
}

/** 휴대폰이 찾은 결과. 확인하지 못했으면 foundObjects가 null이다. */
export function toCheck(
  foundObjects: readonly FoundObject[] | null,
): PhotoCheck {
  return foundObjects === null
    ? { status: 'unavailable', objects: [] }
    : { status: 'done', objects: [...foundObjects] };
}

/** 치워야 하는 것만 고른다. 배치 사진에는 모니터와 상반신도 들어 있다. */
export function listClutter({
  objects,
}: Pick<PhotoCheck, 'objects'>): FoundObject[] {
  return objects.filter(
    ({ name }) => clutterNameSchema.safeParse(name).success,
  );
}

/** 배치 사진에서 찾지 못한 것. 손은 자동으로 찾지 않으므로 넣지 않는다. */
export function listMissingParts({
  status,
  objects,
}: PhotoCheck): DetectedPart[] {
  return status === 'done'
    ? detectedPartSchema.options.filter(
        (part) => !objects.some(({ name }) => name === part),
      )
    : [];
}

/** 다시 찍지 않아도 되는지. 휴대폰이 확인하지 못했으면 막지 않고 담당자가 직접 보게 한다. */
export function isPlacementReady(check: PhotoCheck): boolean {
  return (
    listMissingParts(check).length === 0 && listClutter(check).length === 0
  );
}
