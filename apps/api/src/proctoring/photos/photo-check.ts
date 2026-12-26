import {
  type DeskItem,
  deskItemSchema,
  type FoundObject,
  type PhotoCheck,
  type PhotoCheckStatus,
  type PhotoKind,
} from '@project-c/contracts';
import { proctoringPhotos } from '@project-c/database';
import { type SQL, sql } from 'drizzle-orm';
import { deskObjects } from '../../vision/desk-objects.js';
import type { ObjectDescription } from '../../vision/object-detector.js';
import { placementParts } from '../../vision/placement-parts.js';

/** 서버가 물건을 찾아 보고, 응시자가 결과를 확인해야 다음으로 넘어가는 사진 */
export type CheckedKind = Extract<PhotoKind, 'desk' | 'placement'>;
export const CHECKED_KINDS: readonly CheckedKind[] = ['desk', 'placement'];

/** 올린 뒤 이만큼 지나면 확인하지 못한 것으로 보고 응시자를 보낸다. 늦게 나온 결과는 버린다. */
const CHECK_TIMEOUT_SECONDS = 30;

export const isCheckExpired: SQL<boolean> = sql<boolean>`${proctoringPhotos.uploadedAt} <= now() - make_interval(secs => ${CHECK_TIMEOUT_SECONDS})`;

/**
 * 책상에서 이 점수부터 치우라고 알린다. 공개 사진 60장에서 0.3은 물건 65개 중 54개를 찾고 31건을 잘못 찾았고,
 * 0.4는 49개를 찾고 11건을 잘못 찾았다. 놓친 것은 체크리스트와 주변 영상이 보완한다.
 */
const MIN_DESK_SCORE = 0.4;

export function describeTargets(
  kind: CheckedKind,
): readonly ObjectDescription<FoundObject['name']>[] {
  switch (kind) {
    case 'desk':
      return deskObjects.map((target) => ({
        ...target,
        minScore: MIN_DESK_SCORE,
      }));
    case 'placement':
      return placementParts;
    default:
      throw new Error(`처리하지 않은 종류: ${kind satisfies never}`);
  }
}

interface CheckedPhoto {
  readonly checkStartedAt: Date | null;
  readonly checkFailure: 'unavailable' | 'unreadable' | null;
  readonly foundObjects: unknown;
  /** 아직 올리지 않은 사진이면 null이다. */
  readonly isExpired: boolean | null;
}

export function getCheckStatus({
  checkStartedAt,
  checkFailure,
  foundObjects,
  isExpired,
}: CheckedPhoto): PhotoCheckStatus {
  if (foundObjects !== null) {
    return 'done';
  }
  if (checkFailure !== null) {
    return checkFailure;
  }
  if (isExpired) {
    return 'unavailable';
  }
  return checkStartedAt === null ? 'waiting' : 'checking';
}

/** 응시자가 넘어가려면 아직 답해야 하는 물건이 있는지. 배치는 응시자가 눈으로 확인하므로 결과로 막지 않는다. */
export function hasUnansweredObjects(
  kind: PhotoKind,
  objects: PhotoCheck['objects'],
): boolean {
  return kind === 'desk' && objects.some(({ isDismissed }) => !isDismissed);
}

/** 체크리스트의 순서대로, 겹치지 않게 돌려준다. */
export function pickDeskItems(values: readonly string[]): DeskItem[] {
  return deskItemSchema.options.filter((item) => values.includes(item));
}
