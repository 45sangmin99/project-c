import type {
  ProctoringFlag,
  ProctoringRecord,
  RecordingChannel,
} from '@project-c/contracts';

/** 녹화를 시작한 때부터 잰 구간 */
export interface PlaybackRange {
  readonly startMs: number;
  readonly endMs: number;
}

export interface PlaybackSegment extends PlaybackRange {
  readonly id: string;
  /** 실시간으로 받아 이 브라우저에 담아 둔 영상의 주소. 서버의 녹화 영상이면 없다. */
  readonly src?: string;
}

export interface PlaybackGap extends PlaybackRange {
  readonly channel: RecordingChannel;
}

/** 재생 막대와 목록에 보여 줄 의심 장면 */
export interface PlaybackScene
  extends PlaybackRange, Pick<ProctoringFlag, 'key' | 'type' | 'channel'> {
  /** 짧게 되풀이한 것을 묶은 장면이면 하나씩의 구간 */
  readonly repeats: readonly PlaybackRange[] | null;
  /** 기록을 읽을 때 저장되어 있던 판단 */
  readonly verdict: ProctoringFlag['verdict'];
}

export interface Playback {
  readonly durationMs: number;
  readonly segments: Readonly<
    Record<RecordingChannel, readonly PlaybackSegment[]>
  >;
  /** 시작한 순서 */
  readonly gaps: readonly PlaybackGap[];
  /** 시작한 순서 */
  readonly scenes: readonly PlaybackScene[];
  /** 웹캠의 얼굴 수를 모르는 구간 */
  readonly uncheckedFaces: readonly PlaybackRange[];
  /** 웹캠의 얼굴을 시작 전 얼굴 사진과 비교한 횟수 */
  readonly comparedFaceCount: number;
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
  const durationMs = record.endedAt
    ? Date.parse(record.endedAt) - origin
    : Math.max(0, ...segments.map(({ endMs }) => endMs));
  /** 끝내지 않고 나간 기록에서는 마지막 영상보다 늦게 시작한 장면이 있을 수 있다. */
  function toRange(range: {
    readonly startedAt: string;
    readonly endedAt: string;
  }): PlaybackRange {
    return {
      startMs: Math.min(Date.parse(range.startedAt) - origin, durationMs),
      endMs: Math.min(Date.parse(range.endedAt) - origin, durationMs),
    };
  }
  return {
    durationMs,
    segments: {
      screen: pick('screen'),
      camera: pick('camera'),
      phone: pick('phone'),
    },
    gaps: record.gaps
      .map((gap) => ({ channel: gap.channel, ...toRange(gap) }))
      .toSorted((a, b) => a.startMs - b.startMs),
    scenes: record.flags.map((flag) => ({
      key: flag.key,
      type: flag.type,
      channel: flag.channel,
      verdict: flag.verdict,
      repeats: flag.repeats?.map(toRange) ?? null,
      ...toRange(flag),
    })),
    uncheckedFaces: record.uncheckedFaces.map(toRange),
    comparedFaceCount: record.comparedFaceCount,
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

/** 담아 둔 영상이 있는 구간은 그것으로 본다. 되돌려 보는 사이에 녹화 영상이 올라와도 재생이 끊기지 않는다. */
export function mergeSegments(
  recorded: readonly PlaybackSegment[],
  buffered: readonly PlaybackSegment[],
): readonly PlaybackSegment[] {
  const isBuffered = (positionMs: number) =>
    buffered.some(
      ({ startMs, endMs }) => startMs <= positionMs && positionMs < endMs,
    );
  return [
    ...recorded.filter(
      ({ startMs, endMs }) => !(isBuffered(startMs) && isBuffered(endMs - 1)),
    ),
    ...buffered,
  ].toSorted((a, b) => a.startMs - b.startMs);
}

/** 녹화기마다 조금씩 늦게 시작한다. 이만큼 안에 함께 나오기 시작하면 모두 나올 때까지 옮긴다. */
const MAX_START_GAP_MS = 3000;

/** positionMs에 보여 줄 영상이 없으면, 그 뒤로 영상이 나오기 시작하는 때를 돌려준다. */
export function findVisiblePosition(
  { segments }: Pick<Playback, 'segments'>,
  positionMs: number,
): number {
  const starts = Object.values(segments).flatMap((channel) => {
    const { current, next } = findNearbySegments(channel, positionMs);
    if (current) {
      return [positionMs];
    }
    return next ? [next.startMs] : [];
  });
  const earliest = Math.min(...starts);
  return starts.length === 0
    ? positionMs
    : Math.max(
        ...starts.filter((startMs) => startMs - earliest <= MAX_START_GAP_MS),
      );
}

/** 이보다 오래 영상이 오지 않은 기기는 끊긴 것으로 보고 기다리지 않는다. */
const MAX_LATE_MS = 30_000;

/** 응시 중인 기록에서 모든 영상이 나오는 마지막 위치. 영상마다 올라오는 때가 다르다. */
export function findLatestPosition({
  segments,
}: Pick<Playback, 'segments'>): number {
  const ends = Object.values(segments).flatMap((channel) => {
    const last = channel.at(-1);
    return last ? [last.endMs] : [];
  });
  const latest = Math.max(0, ...ends);
  return Math.min(
    latest,
    ...ends.filter((endMs) => latest - endMs <= MAX_LATE_MS),
  );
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
