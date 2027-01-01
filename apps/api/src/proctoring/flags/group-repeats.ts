import type { TimeRange } from './face-spans.js';

/** 이보다 길어야 한 번으로 센다. 얼굴은 1초마다 확인하므로, 한 번만 잘못 본 것은 세지 않는다. */
export const MIN_REPEAT_MS = 1000;

export interface RepeatRule {
  /** 이 시간 안에 되풀이한 것을 한 장면으로 묶는다. 묶은 장면은 이보다 길어지지 않는다. */
  readonly windowMs: number;
  readonly minCount: number;
  readonly minTotalMs: number;
}

/**
 * 한 번씩은 짧아서 장면이 되지 않지만 되풀이한 것을 묶는다. ranges는 시작한 순서로 있어야 한다.
 * 앞에서부터 묶고, 묶은 것은 다시 쓰지 않는다. 뒤에 더 생겨도 이미 묶은 장면의 시작이 바뀌지 않고, 판단한 장면이 끝없이
 * 길어지지 않는다.
 */
export function groupRepeats(
  ranges: readonly TimeRange[],
  { windowMs, minCount, minTotalMs }: RepeatRule,
): TimeRange[][] {
  const separate = removeOverlaps(ranges);
  const groups: TimeRange[][] = [];
  let index = 0;
  while (index < separate.length) {
    const untilMs = separate[index].startMs + windowMs;
    const group = separate
      .slice(index)
      .filter(({ startMs, endMs }) => startMs < untilMs && endMs <= untilMs);
    const totalMs = group.reduce(
      (total, { startMs, endMs }) => total + endMs - startMs,
      0,
    );
    if (group.length >= minCount && totalMs >= minTotalMs) {
      groups.push(group);
      index += group.length;
    } else {
      index += 1;
    }
  }
  return groups;
}

/** 새로고침하는 사이에 같은 이탈이 두 번 적혔을 수 있다. */
function removeOverlaps(ranges: readonly TimeRange[]): TimeRange[] {
  const separate: TimeRange[] = [];
  for (const range of ranges) {
    const last = separate.at(-1);
    if (!last || range.startMs >= last.endMs) {
      separate.push(range);
    }
  }
  return separate;
}
