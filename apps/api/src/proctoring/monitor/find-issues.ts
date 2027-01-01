import {
  type AttemptIssue,
  type AttemptIssueType,
  MAX_WINDOW_LEFT_MS,
  type PhoneStatus,
} from '@project-c/contracts';

/** 컴퓨터는 4초마다 소식을 보낸다. 휴대폰이 끊긴 것으로 보는 시간과 같다. */
export const COMPUTER_LOST_MS = 10_000;

interface OngoingFacts {
  /** 컴퓨터가 마지막으로 소식을 보낸 시각. 아직 보내지 않았으면 시작한 시각이다. */
  readonly computerSeenAt: Date;
  /** 화면이나 웹캠의 녹화가 멈춘 시각 */
  readonly recordingStoppedAt: Date | null;
  readonly faceAwayAt: Date | null;
  readonly phone: PhoneStatus;
  readonly phoneSeenAt: Date | null;
  /** 아직 돌아오지 않은 창 이탈과, 아직 빼지 않은 모니터가 시작된 시각 */
  readonly windowLeftAt: Date | null;
  readonly monitorAddedAt: Date | null;
}

/** 응시 중인 사람에게 지금 이어지고 있는 문제를 급한 순서로 찾는다. */
export function findIssues(
  {
    computerSeenAt,
    recordingStoppedAt,
    faceAwayAt,
    phone,
    phoneSeenAt,
    windowLeftAt,
    monitorAddedAt,
  }: OngoingFacts,
  now: Date,
): AttemptIssue[] {
  const phoneIssues: AttemptIssue[] = [];
  if (phone === 'lost') {
    phoneIssues.push(createIssue('phone-lost', phoneSeenAt));
  } else if (phone === 'camera-off') {
    phoneIssues.push(createIssue('phone-camera-off', null));
  }

  const isComputerLost = +now - +computerSeenAt > COMPUTER_LOST_MS;
  if (isComputerLost || recordingStoppedAt) {
    // 컴퓨터가 마지막으로 알린 창과 얼굴은 지금의 상태가 아닐 수 있다.
    return [
      createIssue('computer-lost', recordingStoppedAt ?? computerSeenAt),
      ...phoneIssues,
    ];
  }

  const issues = [...phoneIssues];
  if (monitorAddedAt) {
    issues.push(createIssue('monitor-added', monitorAddedAt));
  }
  if (windowLeftAt && +now - +windowLeftAt > MAX_WINDOW_LEFT_MS) {
    issues.push(createIssue('window-left', windowLeftAt));
  }
  if (faceAwayAt) {
    issues.push(createIssue('no-face', faceAwayAt));
  }
  return issues;
}

function createIssue(type: AttemptIssueType, since: Date | null): AttemptIssue {
  return { type, since: since?.toISOString() ?? null };
}
