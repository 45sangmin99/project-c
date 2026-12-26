import { expect, test } from 'vitest';
import { chooseClock, type ClockMeasurement } from './server-clock';

const measure = (
  clockOffsetMs: number,
  roundTripMs: number,
): ClockMeasurement => ({
  clockOffsetMs,
  roundTripMs,
  session: {
    id: '019b5a00-0000-7000-8000-000000000000',
    mode: 'exam',
    startedAt: null,
    endedAt: null,
    serverTime: '2026-12-26T09:00:00.000Z',
  },
});

test('왕복이 짧은 값을 쓰고, 기기의 시계가 바뀌면 느린 값이라도 새로 쓴다', () => {
  const fast = measure(100, 20);
  const slow = measure(130, 200);
  expect(chooseClock(null, slow)).toBe(slow);
  expect(chooseClock(slow, fast)).toBe(fast);
  expect(chooseClock(fast, slow)).toBe(fast);

  const changed = measure(-59_900, 200);
  expect(chooseClock(fast, changed)).toBe(changed);
});
