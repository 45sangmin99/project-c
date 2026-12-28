import type { RecordingChannel, RecordingGap } from '@project-c/contracts';

/** 녹화를 시작하고 끝낼 때와 조각을 바꿀 때 생기는 짧은 틈은 세지 않는다. */
export const TOLERANCE_MS = 2000;
/** 휴대폰은 시작한 것을 서버에 물어서 알므로 더 늦게 시작할 수 있다. */
const PHONE_START_TOLERANCE_MS = 4000;
/** 응시 중에는 종류마다 조각이 다른 때에 도착한다. 이만큼 오지 않아야 마지막 조각 뒤를 빈 구간으로 본다. */
export const ONGOING_TOLERANCE_MS = 30_000;

interface SegmentTime {
  readonly channel: RecordingChannel;
  readonly startedAt: Date;
  readonly durationMs: number;
}

interface RecordingPeriod {
  readonly startedAt: Date;
  /** 끝내지 않고 나갔으면 null이다. 이때는 마지막으로 받은 영상까지만 본다. */
  readonly endedAt: Date | null;
  readonly channels: readonly RecordingChannel[];
  readonly segments: readonly SegmentTime[];
}

/** 녹화해야 했지만 영상이 없는 구간을 종류별로 찾는다. */
export function findRecordingGaps({
  startedAt,
  endedAt,
  channels,
  segments,
}: RecordingPeriod): RecordingGap[] {
  const lastSegmentEnd = Math.max(
    startedAt.getTime(),
    ...segments.map(getSegmentEnd),
  );
  const periodEnd = endedAt?.getTime() ?? lastSegmentEnd;

  return channels.flatMap((channel) => {
    const gaps: RecordingGap[] = [];
    let coveredUntil = startedAt.getTime();

    function addGapUntil(time: number, minTolerance = 0): void {
      const isPhoneStart =
        channel === 'phone' && coveredUntil === startedAt.getTime();
      const tolerance = Math.max(
        minTolerance,
        isPhoneStart ? PHONE_START_TOLERANCE_MS : TOLERANCE_MS,
      );
      if (time - coveredUntil > tolerance) {
        gaps.push({
          channel,
          startedAt: new Date(coveredUntil).toISOString(),
          endedAt: new Date(time).toISOString(),
        });
      }
    }

    const ownSegments = segments
      .filter((segment) => segment.channel === channel)
      .toSorted((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
    for (const segment of ownSegments) {
      // 끝난 뒤에 시작한 조각이 있어도 시험 밖을 빈 구간으로 적지 않는다.
      addGapUntil(Math.min(segment.startedAt.getTime(), periodEnd));
      coveredUntil = Math.max(coveredUntil, getSegmentEnd(segment));
    }
    addGapUntil(periodEnd, endedAt === null ? ONGOING_TOLERANCE_MS : 0);
    return gaps;
  });
}

function getSegmentEnd({ startedAt, durationMs }: SegmentTime): number {
  return startedAt.getTime() + durationMs;
}
