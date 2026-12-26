import type {
  ProctoringRecord,
  RecordingChannel,
  RecordingGap,
} from '@project-c/contracts';

/** 녹화를 시작한 때부터 잰 구간 */
export interface PlaybackRange {
  readonly startMs: number;
  readonly endMs: number;
}

export interface PlaybackSegment extends PlaybackRange {
  readonly id: string;
}

export interface PlaybackGap extends PlaybackRange {
  readonly channel: RecordingChannel;
}

export interface Playback {
  readonly durationMs: number;
  readonly segments: Readonly<
    Record<RecordingChannel, readonly PlaybackSegment[]>
  >;
  /** 시작한 순서 */
  readonly gaps: readonly PlaybackGap[];
}

export function createPlayback(record: ProctoringRecord): Playback {
  const origin = Date.parse(record.startedAt);
  const segments = record.segments.map((segment) => {
    const startMs = Date.parse(segment.startedAt) - origin;
    return {
      id: segment.id,
      channel: segment.channel,
      startMs,
      endMs: startMs + segment.durationMs,
    };
  });
  function pick(channel: RecordingChannel): PlaybackSegment[] {
    return segments
      .filter((segment) => segment.channel === channel)
      .toSorted((a, b) => a.startMs - b.startMs);
  }
  return {
    durationMs: record.endedAt
      ? Date.parse(record.endedAt) - origin
      : Math.max(0, ...segments.map(({ endMs }) => endMs)),
    segments: {
      screen: pick('screen'),
      camera: pick('camera'),
      phone: pick('phone'),
    },
    gaps: record.gaps
      .map((gap: RecordingGap) => ({
        channel: gap.channel,
        startMs: Date.parse(gap.startedAt) - origin,
        endMs: Date.parse(gap.endedAt) - origin,
      }))
      .toSorted((a, b) => a.startMs - b.startMs),
  };
}

interface NearbySegments {
  readonly current: PlaybackSegment | undefined;
  readonly next: PlaybackSegment | undefined;
}

/**
 * 휴대폰을 바꾸면 두 휴대폰의 조각이 길게 겹칠 수 있다.
 * 겹친 구간에서는 나중에 시작한 조각을 고르고, 그 조각이 먼저 끝나면 앞의 조각으로 돌아간다.
 */
export function findNearbySegments(
  segments: readonly PlaybackSegment[],
  positionMs: number,
): NearbySegments {
  const nextIndex = segments.findIndex(({ startMs }) => startMs > positionMs);
  const next = nextIndex === -1 ? undefined : segments[nextIndex];
  const started = nextIndex === -1 ? segments : segments.slice(0, nextIndex);
  return {
    current: started.findLast(({ endMs }) => positionMs < endMs),
    next,
  };
}

/** 예: 83000 → 1:23, 3723000 → 1:02:03 */
export function formatPosition(positionMs: number): string {
  const seconds = Math.floor(positionMs / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = String(seconds % 60).padStart(2, '0');
  return hours === 0
    ? `${minutes}:${rest}`
    : `${hours}:${String(minutes).padStart(2, '0')}:${rest}`;
}
