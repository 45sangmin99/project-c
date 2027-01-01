import type { FoundObject } from '@project-c/contracts';

/** 주변을 찍는 동안 뽑은 장면 하나 */
export interface CheckedFrame {
  /** 찍기 시작한 때부터 지난 시간 */
  readonly atMs: number;
  readonly photo: Blob;
  /** 휴대폰이 확인하지 못했으면 null이다. */
  readonly foundObjects: readonly FoundObject[] | null;
}

/** 휴대폰 화면에서 한눈에 볼 수 있는 수 */
const MAX_SHOWN = 4;
/** 같은 물건이 이어서 나온 장면을 거듭 보여 주지 않도록 이만큼은 떨어진 것을 고른다. */
const MIN_GAP_MS = 2000;

/** 치울 것이 뚜렷하게 나온 장면을 골라 나온 순서대로 돌려준다. */
export function pickClutteredFrames(
  frames: readonly CheckedFrame[],
): CheckedFrame[] {
  const picked: CheckedFrame[] = [];
  const cluttered = frames
    .filter(({ foundObjects }) => foundObjects && foundObjects.length > 0)
    .sort((a, b) => getTopScore(b) - getTopScore(a));
  for (const frame of cluttered) {
    const isApart = picked.every(
      ({ atMs }) => Math.abs(atMs - frame.atMs) >= MIN_GAP_MS,
    );
    if (isApart && picked.length < MAX_SHOWN) {
      picked.push(frame);
    }
  }
  return picked.sort((a, b) => a.atMs - b.atMs);
}

/** 고른 장면에서 찾은 것을 시각과 함께 적는다. 한 장면도 확인하지 못했으면 null이다. */
export function listFoundInClip(
  frames: readonly CheckedFrame[],
): FoundObject[] | null {
  if (frames.every(({ foundObjects }) => foundObjects === null)) {
    return null;
  }
  return pickClutteredFrames(frames).flatMap(({ atMs, foundObjects }) =>
    (foundObjects ?? []).map((found) => ({ ...found, atMs })),
  );
}

function getTopScore({ foundObjects }: CheckedFrame): number {
  return Math.max(...(foundObjects ?? []).map(({ score }) => score));
}
