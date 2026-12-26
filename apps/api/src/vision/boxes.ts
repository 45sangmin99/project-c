/** 사진의 왼쪽 위를 (0, 0), 오른쪽 아래를 (1, 1)로 본 위치 */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ScoredBox {
  readonly score: number;
  readonly box: Box;
}

/** 같은 것을 여러 번 찾은 결과에서 점수가 가장 높은 것만 남긴다. */
export function removeOverlaps<T extends ScoredBox>(
  found: readonly T[],
  maxOverlap: number,
): T[] {
  const kept: T[] = [];
  for (const candidate of found.toSorted((a, b) => b.score - a.score)) {
    if (!kept.some(({ box }) => getOverlap(box, candidate.box) > maxOverlap)) {
      kept.push(candidate);
    }
  }
  return kept;
}

/** 겹친 넓이를 두 상자를 합친 넓이로 나눈 값 */
export function getOverlap(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) {
    return 0;
  }
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

export function clampToRatio(value: number): number {
  return Math.min(1, Math.max(0, value));
}
