import {
  FACE_SAMPLE_MS,
  type FaceCounts,
  type HeadYaws,
  type UncheckedFaces,
} from '@project-c/contracts';

/** 조각을 바꾸는 사이처럼 짧게 모르는 구간은 앞뒤를 이어서 본다. 녹화가 끊긴 것으로 보는 길이와 같다. */
const MAX_BRIDGE_MS = 2000;

export interface TimeRange {
  readonly startMs: number;
  readonly endMs: number;
}

/** 1초마다 확인한 값을 아는 구간 */
interface Span<T> extends TimeRange {
  readonly value: T;
}

/** 얼굴 수를 아는 구간 */
export type FaceSpan = Span<number>;

export interface CameraSegment {
  readonly startedAt: Date;
  readonly durationMs: number;
  /** 하나도 세지 못했으면 null이다. */
  readonly faceCounts: Readonly<FaceCounts> | null;
  /** 시작 전 얼굴 사진과 비교하지 못했으면 null이다. */
  readonly faceSimilarity: number | null;
  /** 고개의 방향을 하나도 재지 못했으면 null이다. */
  readonly headYaws: Readonly<HeadYaws> | null;
}

export function createFaceSpans(
  segments: readonly CameraSegment[],
  period: TimeRange,
): FaceSpan[] {
  return createSpans(segments, period, ({ faceCounts }) => faceCounts);
}

/**
 * 조각마다 1초 간격으로 확인한 값을 겹치지 않는 한 줄로 잇는다. 받은 순서는 결과를 바꾸지 않는다.
 * 겹친 구간은 재생 화면과 같게 나중에 시작한 조각을 따른다.
 */
export function createSpans<T extends number | boolean>(
  segments: readonly CameraSegment[],
  period: TimeRange,
  getValues: (segment: CameraSegment) => readonly (T | null)[] | null,
): Span<T>[] {
  const spans: Span<T>[] = [];
  for (const segment of sortByStart(segments)) {
    const { startMs: segmentStart, endMs: segmentEnd } = getRange(segment);
    for (const [index, value] of (getValues(segment) ?? []).entries()) {
      const startMs = segmentStart + index * FACE_SAMPLE_MS;
      const range = clip(
        { startMs, endMs: Math.min(startMs + FACE_SAMPLE_MS, segmentEnd) },
        period,
      );
      if (range && value !== null) {
        cover(spans, { ...range, value });
      }
    }
  }
  return spans;
}

/** 시작한 순서로 있는 spans에서 next와 겹친 만큼을 next로 바꾼다. */
function cover<T>(spans: Span<T>[], next: Span<T>): void {
  const later: Span<T>[] = [];
  for (
    let last = spans.at(-1);
    last && last.endMs > next.startMs;
    last = spans.at(-1)
  ) {
    spans.pop();
    if (last.endMs > next.endMs) {
      later.unshift({
        ...last,
        startMs: Math.max(last.startMs, next.endMs),
      });
    }
    if (last.startMs < next.startMs) {
      spans.push({ ...last, endMs: next.startMs });
    }
  }
  spans.push(next, ...later);
}

/**
 * 조건에 맞는 값이 minMs보다 길게 이어진 구간을 찾는다.
 * 짧게 모르는 구간은 이어서 보되 길이에는 넣지 않는다.
 */
export function findRanges<T>(
  spans: readonly Span<T>[],
  isMatch: (value: T) => boolean,
  minMs: number,
): TimeRange[] {
  const ranges: TimeRange[] = [];
  let startMs = 0;
  let endMs = 0;
  let checkedMs = 0;

  function finish(): void {
    if (checkedMs > minMs) {
      ranges.push({ startMs, endMs });
    }
    checkedMs = 0;
  }

  for (const span of spans) {
    if (!isMatch(span.value)) {
      finish();
      continue;
    }
    if (span.startMs - endMs > MAX_BRIDGE_MS) {
      finish();
    }
    if (checkedMs === 0) {
      startMs = span.startMs;
    }
    endMs = span.endMs;
    checkedMs += span.endMs - span.startMs;
  }
  finish();
  return ranges;
}

/** 웹캠 영상은 있지만 얼굴 수를 모르는 구간을 찾는다. */
export function findUncheckedFaces(
  segments: readonly CameraSegment[],
  spans: readonly FaceSpan[],
  period: TimeRange,
): UncheckedFaces[] {
  const unchecked: TimeRange[] = [];
  for (const segment of sortByStart(segments)) {
    const range = clip(getRange(segment), period);
    for (const piece of range ? subtract(range, spans) : []) {
      const last = unchecked.at(-1);
      if (
        last &&
        piece.startMs - last.endMs <= MAX_BRIDGE_MS &&
        !hasSpanBetween(spans, last.endMs, piece.startMs)
      ) {
        unchecked[unchecked.length - 1] = {
          ...last,
          endMs: Math.max(last.endMs, piece.endMs),
        };
      } else {
        unchecked.push(piece);
      }
    }
  }
  return unchecked
    .filter(({ startMs, endMs }) => endMs - startMs > MAX_BRIDGE_MS)
    .map(({ startMs, endMs }) => ({
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
    }));
}

function subtract(range: TimeRange, spans: readonly FaceSpan[]): TimeRange[] {
  const pieces: TimeRange[] = [];
  let startMs = range.startMs;
  for (const span of spans) {
    if (span.endMs <= startMs || span.startMs >= range.endMs) {
      continue;
    }
    if (span.startMs > startMs) {
      pieces.push({ startMs, endMs: span.startMs });
    }
    startMs = span.endMs;
  }
  if (startMs < range.endMs) {
    pieces.push({ startMs, endMs: range.endMs });
  }
  return pieces;
}

function hasSpanBetween(
  spans: readonly FaceSpan[],
  startMs: number,
  endMs: number,
): boolean {
  return spans.some((span) => span.startMs < endMs && span.endMs > startMs);
}

function sortByStart(segments: readonly CameraSegment[]): CameraSegment[] {
  return segments.toSorted((a, b) => +a.startedAt - +b.startedAt);
}

function getRange({ startedAt, durationMs }: CameraSegment): TimeRange {
  return { startMs: +startedAt, endMs: +startedAt + durationMs };
}

/** 겹치는 구간이 없으면 null을 돌려준다. */
export function clip(range: TimeRange, period: TimeRange): TimeRange | null {
  const startMs = Math.max(range.startMs, period.startMs);
  const endMs = Math.min(range.endMs, period.endMs);
  return startMs < endMs ? { startMs, endMs } : null;
}
