import type { AttemptIssue, MonitoredAttempt } from '@project-c/contracts';
import type { AttemptState } from '../../attempt/attempt-status';
import { formatLength, SCENE_NAMES } from '../flags/scene-text';

export interface BoardApplicant {
  readonly id: string;
  readonly name: string;
  readonly inviteToken: string;
  /** 감독 기록이 없을 때 보여 줄 상태 */
  readonly state: AttemptState;
}

export interface BoardRow {
  readonly applicant: BoardApplicant;
  /** 준비 화면을 연 적이 없으면 null이다. */
  readonly attempt: MonitoredAttempt | null;
}

/** 먼저 봐야 하는 순서. 문제가 있으면 새로 생긴 것부터, 나머지는 지원자 목록의 순서를 지킨다. */
export function createBoardRows(
  applicants: readonly BoardApplicant[],
  attempts: readonly MonitoredAttempt[],
): BoardRow[] {
  const attemptsByToken = new Map(
    attempts.map((attempt) => [attempt.inviteToken, attempt]),
  );
  return applicants
    .map((applicant) => ({
      applicant,
      attempt: attemptsByToken.get(applicant.inviteToken) ?? null,
    }))
    .toSorted(
      (a, b) =>
        getRank(a.attempt) - getRank(b.attempt) ||
        getLatestIssueMs(b.attempt) - getLatestIssueMs(a.attempt),
    );
}

/** 보고 있던 순서를 지킨다. 누르려는 사이에 줄이 움직이지 않게 한다. */
export function keepOrder(
  rows: readonly BoardRow[],
  applicantIds: readonly string[],
): BoardRow[] {
  const places = new Map(applicantIds.map((id, index) => [id, index]));
  const getPlace = ({ applicant }: BoardRow) =>
    places.get(applicant.id) ?? Infinity;
  return rows.toSorted((a, b) => getPlace(a) - getPlace(b));
}

function getLatestIssueMs(attempt: MonitoredAttempt | null): number {
  return Math.max(
    0,
    ...(attempt?.issues ?? []).map(({ since }) =>
      since === null ? 0 : Date.parse(since),
    ),
  );
}

function getRank(attempt: MonitoredAttempt | null): number {
  switch (attempt?.state) {
    case 'in-progress':
      return attempt.issues.length > 0 ? 0 : 1;
    case 'left':
      return 2;
    case 'preparing':
      return 3;
    case 'ended':
      return 4;
    case undefined:
      return 5;
    default:
      throw new Error(
        `처리하지 않은 상태: ${attempt?.state satisfies undefined}`,
      );
  }
}

/** 예: 응시 중 3명, 확인 필요 1명 */
export function describeBoard(rows: readonly BoardRow[]): string {
  const ongoing = rows.filter(
    ({ attempt }) => attempt?.state === 'in-progress',
  );
  if (ongoing.length === 0) {
    return '지금 응시 중인 지원자가 없습니다';
  }
  const troubled = ongoing.filter(
    ({ attempt }) => attempt && attempt.issues.length > 0,
  );
  return troubled.length === 0
    ? `응시 중 ${ongoing.length}명, 모두 이상 없음`
    : `응시 중 ${ongoing.length}명, 확인 필요 ${troubled.length}명`;
}

/** 시작한 뒤 지난 시간. 끝났으면 끝날 때까지 걸린 시간이고, 언제 나갔는지 모르면 null이다. */
export function describeTime(
  { state, startedAt, endedAt }: MonitoredAttempt,
  nowMs: number,
  timeLimitMinutes: number,
): string | null {
  if (startedAt === null || state === 'left') {
    return null;
  }
  const minutes = Math.max(
    0,
    Math.floor(
      ((endedAt === null ? nowMs : Date.parse(endedAt)) -
        Date.parse(startedAt)) /
        60_000,
    ),
  );
  return `${timeLimitMinutes}분 중 ${minutes}분`;
}

/** 예: 창 이탈, 2분 전 */
export function describeLastFlag(
  { type, endedAt }: NonNullable<MonitoredAttempt['lastFlag']>,
  nowMs: number,
): string {
  const elapsedMs = nowMs - Date.parse(endedAt);
  const minutes = Math.floor(elapsedMs / 60_000);
  const hours = Math.floor(minutes / 60);
  const name = SCENE_NAMES[type];
  if (hours >= 24) {
    return `${name}, ${Math.floor(hours / 24)}일 전`;
  }
  if (hours >= 1) {
    return `${name}, ${hours}시간 전`;
  }
  return elapsedMs < 1000
    ? `${name}, 방금`
    : `${name}, ${formatLength(minutes >= 1 ? minutes * 60_000 : elapsedMs)} 전`;
}

/** 문제가 이어진 시간. 예: 12초째. 언제부터인지 모르면 null이다. */
export function describeSince(
  { since }: AttemptIssue,
  nowMs: number,
): string | null {
  if (since === null) {
    return null;
  }
  const elapsedMs = Math.max(1000, nowMs - Date.parse(since));
  return `${formatLength(elapsedMs < 60_000 ? elapsedMs : Math.floor(elapsedMs / 60_000) * 60_000)}째`;
}
