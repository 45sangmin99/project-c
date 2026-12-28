import type { FoundObject } from '@project-c/contracts';

/** 사진의 왼쪽 위를 (0, 0), 오른쪽 아래를 (1, 1)로 본 위치 */
export type Box = FoundObject['box'];

export interface ScoredBox {
  readonly score: number;
  readonly box: Box;
}

/** 점수가 높은 것부터 남기고, 이미 남긴 것과 maxOverlap보다 많이 겹치면 같은 것으로 보고 뺀다. */
export function removeOverlaps<T extends ScoredBox>(
  found: readonly T[],
  maxOverlap: number,
): T[] {
  const kept: T[] = [];
  for (const candidate of [...found].sort((a, b) => b.score - a.score)) {
    if (!kept.some(({ box }) => getOverlap(box, candidate.box) > maxOverlap)) {
      kept.push(candidate);
    }
  }
  return kept;
}

/** 겹친 넓이를 두 상자를 합친 넓이로 나눈 값 */
export function getOverlap(a: Box, b: Box): number {
  const shared = getSharedArea(a, b);
  return shared === 0 ? 0 : shared / (getArea(a) + getArea(b) - shared);
}

/** inner의 넓이 가운데 outer 안에 있는 비율 */
export function getInsideRatio(inner: Box, outer: Box): number {
  const area = getArea(inner);
  return area === 0 ? 0 : getSharedArea(inner, outer) / area;
}

function getSharedArea(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

function getArea({ width, height }: Box): number {
  return width * height;
}

/** 상자에서 사진 밖으로 나간 부분을 뺀다. */
export function clipToImage({ x, y, width, height }: Box): Box {
  const left = clampToRatio(x);
  const top = clampToRatio(y);
  return {
    x: left,
    y: top,
    width: clampToRatio(x + width) - left,
    height: clampToRatio(y + height) - top,
  };
}

export function clampToRatio(value: number): number {
  return Math.min(1, Math.max(0, value));
}
