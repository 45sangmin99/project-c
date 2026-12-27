import type { PhotoCheck, PhotoKind } from '@project-c/contracts';

/** 휴대폰이 물건을 찾아 보고, 응시자가 결과를 확인해야 다음으로 넘어가는 사진 */
export type CheckedKind = Extract<PhotoKind, 'desk' | 'placement'>;
export const CHECKED_KINDS: readonly CheckedKind[] = ['desk', 'placement'];

/** 응시자가 넘어가려면 아직 답해야 하는 물건이 있는지. 배치는 응시자가 눈으로 확인하므로 결과로 막지 않는다. */
export function hasUnansweredObjects(
  kind: PhotoKind,
  objects: PhotoCheck['objects'],
): boolean {
  return kind === 'desk' && objects.some(({ isDismissed }) => !isDismissed);
}
