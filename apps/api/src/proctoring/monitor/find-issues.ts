import {
  type AttemptIssue,
  type ComputerChannel,
  computerChannelSchema,
  type FaceCounts,
  MAX_WINDOW_LEFT_MS,
  type PhoneStatus,
  type ProctoringEventType,
} from '@project-c/contracts';

/** 조각은 약 10초마다 온다. 업로드가 조금 늦은 것은 끊긴 것으로 보지 않는다. */
const COMPUTER_LOST_MS = 40_000;
/** 마지막 조각의 끝에서 이만큼(초) 이어서 얼굴이 없으면 지금도 없는 것으로 본다. */
const NO_FACE_COUNT = 3;

export interface LatestSegment {
  readonly channel: ComputerChannel;
  readonly uploadedAt: Date;
  readonly faceCounts: Readonly<FaceCounts> | null;
}

interface OngoingFacts {
  readonly startedAt: Date;
  /** 영상의 종류마다 마지막 조각 하나 */
  readonly latestSegments: readonly LatestSegment[];
  readonly phone: PhoneStatus;
  /** 아직 끝나지 않은 사건 */
  readonly openEvents: readonly {
    readonly type: ProctoringEventType;
    readonly startedAt: Date;
  }[];
}

/** 응시 중인 사람에게 지금 이어지고 있는 문제를 급한 순서로 찾는다. */
export function findIssues(
  { startedAt, latestSegments, phone, openEvents }: OngoingFacts,
  now: Date,
): AttemptIssue[] {
  const phoneIssues: AttemptIssue[] = [];
  if (phone === 'lost') {
    phoneIssues.push('phone-lost');
  } else if (phone === 'camera-off') {
    phoneIssues.push('phone-camera-off');
  }

  const isComputerLost = computerChannelSchema.options.some((channel) => {
    const latest = latestSegments.find(
      (segment) => segment.channel === channel,
    );
    return +now - +(latest?.uploadedAt ?? startedAt) > COMPUTER_LOST_MS;
  });
  if (isComputerLost) {
    // 컴퓨터가 마지막으로 알린 창과 얼굴은 지금의 상태가 아닐 수 있다.
    return ['computer-lost', ...phoneIssues];
  }

  const issues = [...phoneIssues];
  if (openEvents.some(({ type }) => type === 'monitor-added')) {
    issues.push('monitor-added');
  }
  if (
    openEvents.some(
      (event) =>
        event.type === 'window-left' &&
        +now - +event.startedAt > MAX_WINDOW_LEFT_MS,
    )
  ) {
    issues.push('window-left');
  }
  const camera = latestSegments.find(({ channel }) => channel === 'camera');
  const lastCounts = camera?.faceCounts?.slice(-NO_FACE_COUNT) ?? [];
  if (
    lastCounts.length === NO_FACE_COUNT &&
    lastCounts.every((count) => count === 0)
  ) {
    issues.push('no-face');
  }
  return issues;
}
