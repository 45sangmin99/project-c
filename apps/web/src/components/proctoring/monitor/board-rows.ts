import type {
  AttemptIssue,
  MonitoredAttempt,
  UnjudgedScenes,
} from '@project-c/contracts';
import type { AttemptState } from '../../attempt/attempt-status';
import { formatLength } from '../flags/scene-text';
import { getPriority, getSceneRank, sortScenes } from './scene-priority';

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

/**
 * 먼저 봐야 하는 순서. 응시가 끝났어도 판단하지 않은 의심 장면이 있으면 위에 둔다.
 * 그다음은 지금 이어지는 문제가 새로 생긴 것부터, 나머지는 지원자 목록의 순서를 지킨다.
 */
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
        compareScenes(listSuspicious(a.attempt), listSuspicious(b.attempt)) ||
        getRank(a.attempt) - getRank(b.attempt) ||
        getLatestIssueMs(b.attempt) - getLatestIssueMs(a.attempt),
    );
}

/** 담당자가 확인할 장면. 잠깐 끊긴 녹화는 뺀다. 먼저 볼 것이 앞에 온다. */
export function listSuspicious(
  attempt: MonitoredAttempt | null,
): UnjudgedScenes[] {
  return sortScenes(attempt?.unjudgedScenes ?? []).filter(
    (scenes) => getPriority(scenes) !== 'connection',
  );
}

const MAX_CARD_TYPES = 2;

interface CardScenes {
  readonly shown: readonly UnjudgedScenes[];
  /** 카드에 적지 않은 종류의 수 */
  readonly hiddenCount: number;
}

/** 카드의 높이가 고르도록 먼저 볼 종류만 남긴다. 모든 종류는 표에서 본다. */
export function shortenScenes(scenes: readonly UnjudgedScenes[]): CardScenes {
  const shown = scenes.slice(0, MAX_CARD_TYPES);
  return { shown, hiddenCount: scenes.length - shown.length };
}

/** 가장 먼저 볼 종류를 견주고, 같으면 그 횟수가 많은 쪽을, 그것도 같으면 다음 종류를 견준다. */
function compareScenes(
  a: readonly UnjudgedScenes[],
  b: readonly UnjudgedScenes[],
): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const [mine, other] = [a.at(i), b.at(i)];
    if (!mine || !other) {
      return mine ? -1 : 1;
    }
    const order =
      getSceneRank(mine) - getSceneRank(other) || other.count - mine.count;
    if (order !== 0) {
      return order;
    }
  }
  return 0;
}

export type BoardFilter = 'suspicious' | 'in-progress' | 'connection' | 'all';

const CONNECTION_ISSUES: readonly AttemptIssue['type'][] = [
  'computer-lost',
  'phone-lost',
  'phone-camera-off',
];

export function matchesFilter(
  { attempt }: BoardRow,
  filter: BoardFilter,
): boolean {
  switch (filter) {
    case 'suspicious':
      return listSuspicious(attempt).length > 0;
    case 'in-progress':
      return attempt?.state === 'in-progress';
    case 'connection':
      return (
        attempt !== null &&
        (attempt.issues.some(({ type }) => CONNECTION_ISSUES.includes(type)) ||
          attempt.unjudgedScenes.some(({ type }) => type === 'recording-gap'))
      );
    case 'all':
      return true;
    default:
      throw new Error(`처리하지 않은 목록: ${filter satisfies never}`);
  }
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

/** 예: 확인할 지원자 3명, 장면 7개 */
export function describeBoard(rows: readonly BoardRow[]): string {
  const counts = rows
    .map(({ attempt }) =>
      listSuspicious(attempt).reduce(
        (total, { count, sceneCount = count }) => total + sceneCount,
        0,
      ),
    )
    .filter((count) => count > 0);
  return counts.length === 0
    ? '지금 확인할 장면이 없습니다'
    : `확인할 지원자 ${counts.length}명, 장면 ${counts.reduce((total, count) => total + count, 0)}개`;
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

/** 마지막 장면이 끝난 지 얼마나 됐는지. 예: 2분 전 */
export function describeLastFlag(
  { endedAt }: NonNullable<MonitoredAttempt['lastFlag']>,
  nowMs: number,
): string {
  const elapsedMs = nowMs - Date.parse(endedAt);
  const minutes = Math.floor(elapsedMs / 60_000);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) {
    return `${Math.floor(hours / 24)}일 전`;
  }
  if (hours >= 1) {
    return `${hours}시간 전`;
  }
  return elapsedMs < 1000
    ? '방금'
    : `${formatLength(minutes >= 1 ? minutes * 60_000 : elapsedMs)} 전`;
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
