import type { ProctoringSession } from '@project-c/contracts';

type Timed = Pick<ProctoringSession, 'serverTime'>;

export interface ClockMeasurement<Session extends Timed = ProctoringSession> {
  readonly session: Session;
  /** 서버 시각에서 이 기기의 시각을 뺀 값 */
  readonly clockOffsetMs: number;
  /** 짧을수록 clockOffsetMs가 정확하다. */
  readonly roundTripMs: number;
}

export async function measureClock<Session extends Timed>(
  request: () => Promise<Session>,
): Promise<ClockMeasurement<Session>> {
  const requestedAt = Date.now();
  const session = await request();
  const respondedAt = Date.now();
  return {
    session,
    // 요청과 응답에 걸린 시간의 가운데에 서버가 시각을 적었다고 본다.
    clockOffsetMs:
      Date.parse(session.serverTime) - (requestedAt + respondedAt) / 2,
    roundTripMs: respondedAt - requestedAt,
  };
}

/**
 * 더 정확한 쪽을 고른다. 두 값이 오차로 설명할 수 없을 만큼 다르면 기기의 시계가 바뀐 것이므로 새 값을 쓴다.
 */
export function chooseClock(
  previous: ClockMeasurement | null,
  next: ClockMeasurement,
): ClockMeasurement {
  if (!previous || next.roundTripMs < previous.roundTripMs) {
    return next;
  }
  const maxError = (previous.roundTripMs + next.roundTripMs) / 2 + 1;
  const difference = Math.abs(next.clockOffsetMs - previous.clockOffsetMs);
  return difference > maxError ? next : previous;
}
