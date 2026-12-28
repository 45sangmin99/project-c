import {
  MAX_HEAD_TURNED_MS,
  MAX_MULTIPLE_FACES_MS,
  MAX_NO_FACE_MS,
  MAX_WINDOW_LEFT_MS,
  type ProctoringEventType,
  type ProctoringFlag,
  type RecordingGap,
} from '@project-c/contracts';
import { findDifferentFaces } from './different-faces.js';
import {
  type CameraSegment,
  createFaceSpans,
  findRanges,
  type TimeRange,
} from './face-spans.js';
import { findTurnedHeads } from './turned-heads.js';

/** 이보다 길게 이어져야 의심 장면이다. 바꿔도 영상을 다시 분석하지 않는다. */
export interface FlagThresholds {
  readonly windowLeftMs: number;
  readonly noFaceMs: number;
  readonly multipleFacesMs: number;
  readonly headTurnedMs: number;
}

export const DEFAULT_THRESHOLDS: FlagThresholds = {
  windowLeftMs: MAX_WINDOW_LEFT_MS,
  noFaceMs: MAX_NO_FACE_MS,
  multipleFacesMs: MAX_MULTIPLE_FACES_MS,
  headTurnedMs: MAX_HEAD_TURNED_MS,
};

export interface BrowserEvent {
  readonly type: ProctoringEventType;
  readonly startedAt: Date;
  /** 돌아왔다는 소식을 받지 못했으면 null이다. */
  readonly endedAt: Date | null;
}

export interface SessionPeriod {
  readonly startedAt: Date;
  /** 끝내지 않고 나갔으면 null이다. */
  readonly endedAt: Date | null;
  readonly now: Date;
}

export interface FlagFacts extends SessionPeriod {
  readonly events: readonly BrowserEvent[];
  readonly cameraSegments: readonly CameraSegment[];
  /** 웹캠, 화면, 휴대폰의 빈 구간 */
  readonly gaps: readonly RecordingGap[];
}

/** 담당자의 판단을 붙이기 전의 의심 장면 */
export type UnjudgedFlag = Omit<ProctoringFlag, 'verdict'>;

/** 저장한 사실에 기준을 적용해 의심 장면을 시작한 순서로 돌려준다. */
export function findFlags(
  facts: FlagFacts,
  thresholds = DEFAULT_THRESHOLDS,
): UnjudgedFlag[] {
  const flags = [
    ...findEventFlags(facts, thresholds),
    ...findFaceFlags(facts, thresholds),
    ...facts.gaps.map(({ channel, startedAt, endedAt }) =>
      createFlag('recording-gap', channel, {
        startMs: Date.parse(startedAt),
        endMs: Date.parse(endedAt),
      }),
    ),
  ];
  // 판단은 이름으로 가리키므로 같은 이름이 둘이면 하나만 남긴다.
  const flagsByKey = new Map(flags.map((flag) => [flag.key, flag]));
  return [...flagsByKey.values()].toSorted(
    (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
  );
}

function findFaceFlags(
  facts: FlagFacts,
  { noFaceMs, multipleFacesMs, headTurnedMs }: FlagThresholds,
): UnjudgedFlag[] {
  const period = getPeriod(facts);
  const spans = createFaceSpans(facts.cameraSegments, period);
  return [
    ...findRanges(spans, (count) => count === 0, noFaceMs).map((range) =>
      createFlag('no-face', null, range),
    ),
    ...findRanges(spans, (count) => count >= 2, multipleFacesMs).map((range) =>
      createFlag('multiple-faces', null, range),
    ),
    ...findDifferentFaces(facts.cameraSegments, period).map((range) =>
      createFlag('different-face', null, range),
    ),
    ...findTurnedHeads(facts.cameraSegments, period, headTurnedMs).map(
      (range) => createFlag('head-turned', null, range),
    ),
  ];
}

function findEventFlags(
  facts: FlagFacts,
  { windowLeftMs }: FlagThresholds,
): UnjudgedFlag[] {
  const period = getPeriod(facts);
  const lastSeenMs = Math.max(
    +facts.startedAt,
    ...facts.cameraSegments.map(
      ({ startedAt, durationMs }) => +startedAt + durationMs,
    ),
  );
  return facts.events.flatMap(({ type, startedAt, endedAt }) => {
    const startMs = Math.max(+startedAt, period.startMs);
    // 돌아오지 않고 창을 닫았으면 지금까지 벗어나 있는 것이다.
    const endMs = Math.min(endedAt ? +endedAt : Infinity, period.endMs);
    if (startMs > endMs || (facts.endedAt && startMs === period.endMs)) {
      return [];
    }
    if (type === 'window-left' && endMs - startMs <= windowLeftMs) {
      return [];
    }
    const isOpen = endedAt === null && facts.endedAt === null;
    return createFlag(type, null, {
      startMs,
      // 끝난 때를 모르면 영상이 있는 데까지만 보여 준다.
      endMs: isOpen ? Math.max(startMs, Math.min(endMs, lastSeenMs)) : endMs,
    });
  });
}

/** 끝내지 않았으면 지금까지로 본다. */
export function getPeriod({
  startedAt,
  endedAt,
  now,
}: SessionPeriod): TimeRange {
  return { startMs: +startedAt, endMs: +(endedAt ?? now) };
}

function createFlag(
  type: ProctoringFlag['type'],
  channel: ProctoringFlag['channel'],
  { startMs, endMs }: TimeRange,
): UnjudgedFlag {
  const startedAt = new Date(startMs).toISOString();
  return {
    key: `${createKeyPrefix({ type, channel })}${startedAt}`,
    type,
    channel,
    startedAt,
    endedAt: new Date(endMs).toISOString(),
  };
}

/** 장면의 이름에서 시작 시각 앞에 오는 부분. 예: recording-gap:camera: */
export function createKeyPrefix({
  type,
  channel,
}: Pick<ProctoringFlag, 'type' | 'channel'>): string {
  return channel ? `${type}:${channel}:` : `${type}:`;
}
