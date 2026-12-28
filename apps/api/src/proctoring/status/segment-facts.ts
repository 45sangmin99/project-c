import {
  type FaceCounts,
  FACE_SAMPLE_MS,
  type HeadYaws,
  MIN_SAME_PERSON_SIMILARITY,
  type RecordingChannel,
} from '@project-c/contracts';
import { canBeTurned, hasTurnedHead } from '../flags/turned-heads.js';
import { ONGOING_TOLERANCE_MS, TOLERANCE_MS } from '../recording-gaps.js';

/** 앞뒤로 이만큼 안에 있는 조각만 보고 정한다. 웹캠의 조각에는 FRONT_WINDOW_MS 안의 웹캠 조각도 필요하다. */
export const NEARBY_MS = 60_000;

interface Segment {
  readonly channel: RecordingChannel;
  readonly startedAt: Date;
  readonly durationMs: number;
  readonly faceCounts: Readonly<FaceCounts> | null;
  readonly faceSimilarity: number | null;
  readonly headYaws: Readonly<HeadYaws> | null;
}

/**
 * 새로 받은 조각 때문에 의심 장면이 달라질 수 있는지. 대부분의 조각은 정상이고 앞의 조각에 이어지므로 다시 계산하지 않는다.
 * nearby는 이 조각의 앞뒤 NEARBY_MS 안에 있는 다른 조각이다. 웹캠의 조각이면 앞뒤 FRONT_WINDOW_MS 안의 웹캠 조각도 넣는다.
 */
export function canChangeFlags(
  segment: Segment,
  nearby: readonly Segment[],
  session: {
    readonly startedAt: Date;
    readonly endedAt: Date | null;
    /** 녹화해야 하는 영상. 휴대폰을 연결한 적이 없으면 휴대폰은 빠진다. */
    readonly channels: readonly RecordingChannel[];
  },
): boolean {
  if (session.endedAt !== null || hasUnusualFaces(segment)) {
    return true;
  }
  const start = +segment.startedAt;
  const own = nearby.filter(({ channel }) => channel === segment.channel);
  if (hasTurnedHead(segment, own)) {
    return true;
  }
  // 늦게 도착해 빈 구간을 메우거나, 뒤에 있는 조각의 정면을 바꿨을 수 있다.
  const isLate = own.some(({ startedAt }) => +startedAt >= start);
  // 겹친 구간은 이 조각의 얼굴을 따르므로, 앞의 조각에서 이어지던 장면이 짧아질 수 있다.
  const isCovering = own.some(
    (other) =>
      getEnd(other) > start &&
      (hasUnusualFaces(other) || canBeTurnedAfter(other, start)),
  );
  const isLinked =
    start - +session.startedAt <= TOLERANCE_MS ||
    own.some((other) => start - getEnd(other) <= TOLERANCE_MS);
  const isOtherOff = session.channels.some((channel) => {
    if (channel === segment.channel) {
      return false;
    }
    const until = Math.max(
      // 가까이에 없으면 적어도 그만큼은 오지 않은 것이다.
      Math.max(+session.startedAt, start - NEARBY_MS),
      ...nearby.filter((other) => other.channel === channel).map(getEnd),
    );
    return (
      // 이 조각으로 다른 영상의 빈 구간이 드러나거나 길어진다.
      getEnd(segment) - until > ONGOING_TOLERANCE_MS ||
      // 이 영상이 한참 밀렸다가 와서, 이미 적어 둔 빈 구간을 메운다. 빈 구간은 앞의 조각이 끝난 때부터 재므로 조금
      // 넉넉하게 본다.
      until - start > ONGOING_TOLERANCE_MS - TOLERANCE_MS
    );
  });
  return isLate || isCovering || !isLinked || isOtherOff;
}

function hasUnusualFaces({ faceCounts, faceSimilarity }: Segment): boolean {
  return (
    (faceCounts?.some((count) => count !== null && count !== 1) ?? false) ||
    (faceSimilarity !== null && faceSimilarity < MIN_SAME_PERSON_SIMILARITY)
  );
}

/** 그때 다음에 옆을 봤을 수 있는지. 그 조각의 정면은 따로 구하지 않고 넉넉하게 본다. */
function canBeTurnedAfter(
  { startedAt, headYaws }: Segment,
  time: number,
): boolean {
  return (
    headYaws?.some(
      (yaw, index) =>
        +startedAt + (index + 1) * FACE_SAMPLE_MS > time && canBeTurned(yaw),
    ) ?? false
  );
}

function getEnd({ startedAt, durationMs }: Segment): number {
  return +startedAt + durationMs;
}
