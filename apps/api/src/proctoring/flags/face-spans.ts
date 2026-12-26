import type { UncheckedFaces } from '@project-c/contracts';

/** 얼굴은 1초에 한 번 센다. */
export const SAMPLE_MS = 1000;
/** 이만큼 실패한 조각은 더 세지 않는다. */
export const MAX_ANALYSIS_FAILURES = 3;
/** 조각을 바꾸는 사이처럼 짧게 모르는 구간은 앞뒤를 이어서 본다. 녹화가 끊긴 것으로 보는 길이와 같다. */
const MAX_BRIDGE_MS = 2000;
/** 보통은 올라오고 몇 초 안에 센다. 이보다 오래 걸리면 차례를 기다리는 것과 구별해 알린다. */
const MAX_WAIT_MS = 2 * 60 * 1000;

export interface TimeRange {
  readonly startMs: number;
  readonly endMs: number;
}

/** 얼굴 수를 아는 구간 */
export interface FaceSpan extends TimeRange {
  readonly count: number;
}

export interface CameraSegment {
  readonly startedAt: Date;
  readonly durationMs: number;
  /** 서버가 파일을 확인한 시각 */
  readonly uploadedAt: Date | null;
  /** 1초마다 센 얼굴 수. 아직 세지 않았으면 null이다. */
  readonly faceCounts: readonly number[] | null;
  readonly analysisFailures: number;
}

/**
 * 조각마다 센 얼굴 수를 겹치지 않는 한 줄로 잇는다. 받은 순서는 결과를 바꾸지 않는다.
 * 겹친 구간은 재생 화면과 같게 나중에 시작한 조각을 따른다.
 */
export function createFaceSpans(
  segments: readonly CameraSegment[],
  period: TimeRange,
): FaceSpan[] {
  const spans: FaceSpan[] = [];
  for (const segment of sortByStart(segments)) {
    const { startMs: segmentStart, endMs: segmentEnd } = getRange(segment);
    for (const [index, count] of (segment.faceCounts ?? []).entries()) {
      const startMs = segmentStart + index * SAMPLE_MS;
      const range = clip(
        { startMs, endMs: Math.min(startMs + SAMPLE_MS, segmentEnd) },
        period,
      );
      if (range) {
        cover(spans, { ...range, count });
      }
    }
  }
  return spans;
}

/** 시작한 순서로 있는 spans에서 next와 겹친 만큼을 next로 바꾼다. */
function cover(spans: FaceSpan[], next: FaceSpan): void {
  const later: FaceSpan[] = [];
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
 * 조건에 맞는 얼굴 수가 minMs보다 길게 이어진 구간을 찾는다.
 * 짧게 모르는 구간은 이어서 보되 길이에는 넣지 않는다.
 */
export function findFaceRanges(
  spans: readonly FaceSpan[],
  isMatch: (count: number) => boolean,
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
    if (!isMatch(span.count)) {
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

interface UncheckedPeriod extends TimeRange {
  readonly now: Date;
  /** 영상을 폐기해 더 셀 수 없는지 */
  readonly areFilesClosed: boolean;
}

/** 웹캠 영상은 있지만 얼굴 수를 모르는 구간을 찾는다. */
export function findUncheckedFaces(
  segments: readonly CameraSegment[],
  spans: readonly FaceSpan[],
  period: UncheckedPeriod,
): UncheckedFaces[] {
  const unchecked: (TimeRange & Pick<UncheckedFaces, 'status'>)[] = [];
  for (const segment of sortByStart(segments)) {
    const range = clip(getRange(segment), period);
    const status = getUncheckedStatus(segment, period);
    for (const piece of range ? subtract(range, spans) : []) {
      const last = unchecked.at(-1);
      if (
        last?.status === status &&
        piece.startMs - last.endMs <= MAX_BRIDGE_MS &&
        !hasSpanBetween(spans, last.endMs, piece.startMs)
      ) {
        unchecked[unchecked.length - 1] = {
          ...last,
          endMs: Math.max(last.endMs, piece.endMs),
        };
      } else {
        unchecked.push({ ...piece, status });
      }
    }
  }
  return unchecked
    .filter(({ startMs, endMs }) => endMs - startMs > MAX_BRIDGE_MS)
    .map(({ startMs, endMs, status }) => ({
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      status,
    }));
}

function getUncheckedStatus(
  { faceCounts, analysisFailures, uploadedAt }: CameraSegment,
  { now, areFilesClosed }: UncheckedPeriod,
): UncheckedFaces['status'] {
  // 앞부분만 센 조각은 나머지에 화면이 없는 것이라 다시 세지 않는다.
  if (faceCounts !== null || analysisFailures >= MAX_ANALYSIS_FAILURES) {
    return 'failed';
  }
  if (areFilesClosed) {
    return 'discarded';
  }
  return uploadedAt !== null && +now - +uploadedAt > MAX_WAIT_MS
    ? 'delayed'
    : 'waiting';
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
