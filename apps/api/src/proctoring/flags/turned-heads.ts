import {
  FRONT_WINDOW_MS,
  MAX_FRONT_DEGREES,
  MIN_TURNED_DEGREES,
} from '@project-c/contracts';
import {
  type CameraSegment,
  createSpans,
  findRanges,
  type TimeRange,
} from './face-spans.js';

type HeadSegment = Pick<CameraSegment, 'startedAt' | 'headYaws'>;

/** 고개가 그 사람의 정면에서 옆으로 돌아간 채 minMs보다 길게 이어진 구간을 찾는다. */
export function findTurnedHeads(
  segments: readonly CameraSegment[],
  period: TimeRange,
  minMs: number,
): TimeRange[] {
  const measured = readYaws(segments);
  const spans = createSpans(segments, period, (segment) =>
    checkTurned(segment, measured),
  );
  return findRanges(spans, (isTurned) => isTurned, minMs);
}

/** 조각에 옆을 본 때가 있는지. others에는 앞의 FRONT_WINDOW_MS 안에 시작한 웹캠 조각이 모두 있어야 한다. */
export function hasTurnedHead(
  segment: HeadSegment,
  others: readonly HeadSegment[],
): boolean {
  return (
    checkTurned(segment, readYaws([segment, ...others]))?.includes(true) ??
    false
  );
}

/** 정면이 어디든 옆을 본 것이 될 수 없으면 false다. */
export function canBeTurned(yaw: number | null): boolean {
  return yaw !== null && Math.abs(yaw) > MIN_TURNED_DEGREES - MAX_FRONT_DEGREES;
}

/** 조각 하나에서 잰 각도 */
interface MeasuredYaws {
  readonly startMs: number;
  readonly yaws: readonly number[];
}

function readYaws(segments: readonly HeadSegment[]): MeasuredYaws[] {
  return segments.map(({ startedAt, headYaws }) => ({
    startMs: +startedAt,
    yaws: headYaws?.filter((yaw) => yaw !== null) ?? [],
  }));
}

function checkTurned(
  { startedAt, headYaws }: HeadSegment,
  measured: readonly MeasuredYaws[],
): (boolean | null)[] | null {
  if (!headYaws?.some(canBeTurned)) {
    return headYaws?.map((yaw) => (yaw === null ? null : false)) ?? null;
  }
  const front = findFront(+startedAt, measured);
  return headYaws.map((yaw) =>
    yaw === null ? null : Math.abs(yaw - front) > MIN_TURNED_DEGREES,
  );
}

const MAX_YAW = 90;

/**
 * 그때까지의 FRONT_WINDOW_MS 동안 잰 각도의 중간값. 뒤에 온 조각은 보지 않으므로, 영상이 순서대로 오는 동안에는 이미
 * 찾은 장면이 바뀌지 않는다. 조각마다 중간값을 먼저 구하면 시작한 직후에 옆을 본 조각 하나가 정면을 바꾼다.
 */
function findFront(startMs: number, measured: readonly MeasuredYaws[]): number {
  // 정렬하지 않도록 각도마다 몇 번 나왔는지 센다.
  const counts = Array<number>(MAX_YAW * 2 + 1).fill(0);
  let total = 0;
  for (const segment of measured) {
    if (
      segment.startMs <= startMs &&
      segment.startMs >= startMs - FRONT_WINDOW_MS
    ) {
      for (const yaw of segment.yaws) {
        counts[yaw + MAX_YAW]++;
      }
      total += segment.yaws.length;
    }
  }
  let index = 0;
  for (
    let seen = counts[0];
    seen <= Math.floor(total / 2) && index < counts.length - 1;
    seen += counts[index]
  ) {
    index++;
  }
  const front = index - MAX_YAW;
  return Math.min(MAX_FRONT_DEGREES, Math.max(-MAX_FRONT_DEGREES, front));
}
