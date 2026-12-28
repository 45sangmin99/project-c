import {
  MAX_FACE_COMPARE_GAP_MS,
  MIN_DIFFERENT_FACE_COUNT,
  MIN_SAME_PERSON_SIMILARITY,
} from '@project-c/contracts';
import { type CameraSegment, clip, type TimeRange } from './face-spans.js';

interface DifferentRun extends TimeRange {
  readonly count: number;
}

/** 웹캠의 얼굴이 시작 전 얼굴 사진과 이어서 다르게 보인 구간을 찾는다. 비교하지 못한 조각은 건너뛴다. */
export function findDifferentFaces(
  segments: readonly CameraSegment[],
  period: TimeRange,
): TimeRange[] {
  const runs: DifferentRun[] = [];
  let hasMatched = false;
  for (const { startedAt, durationMs, faceSimilarity } of segments.toSorted(
    (a, b) => +a.startedAt - +b.startedAt,
  )) {
    const range = clip(
      { startMs: +startedAt, endMs: +startedAt + durationMs },
      period,
    );
    if (range === null || faceSimilarity === null) {
      continue;
    }
    if (faceSimilarity >= MIN_SAME_PERSON_SIMILARITY) {
      hasMatched = true;
      continue;
    }
    const last = runs.at(-1);
    if (
      last &&
      !hasMatched &&
      range.startMs - last.endMs <= MAX_FACE_COMPARE_GAP_MS
    ) {
      runs[runs.length - 1] = {
        startMs: last.startMs,
        endMs: Math.max(last.endMs, range.endMs),
        count: last.count + 1,
      };
    } else {
      runs.push({ ...range, count: 1 });
    }
    hasMatched = false;
  }
  return runs
    .filter(({ count }) => count >= MIN_DIFFERENT_FACE_COUNT)
    .map(({ startMs, endMs }) => ({ startMs, endMs }));
}
