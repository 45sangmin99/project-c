import type { ProctoringSession } from '@project-c/contracts';

export interface ClockMeasurement {
  readonly session: ProctoringSession;
  /** 서버 시각에서 이 기기의 시각을 뺀 값 */
  readonly clockOffsetMs: number;
  /** 짧을수록 clockOffsetMs가 정확하다. */
  readonly roundTripMs: number;
}

export async function measureClock(
  request: () => Promise<ProctoringSession>,
): Promise<ClockMeasurement> {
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
