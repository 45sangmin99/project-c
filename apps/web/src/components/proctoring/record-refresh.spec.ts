import { expect, test } from 'vitest';
import { canRecordGrow } from './record-refresh';

const endedAt = '2026-12-26T09:00:00.000Z';
const minutesLater = (minutes: number) =>
  Date.parse(endedAt) + minutes * 60_000;
const gap = { channel: 'phone', startedAt: endedAt, endedAt } as const;

test('끝나지 않았거나, 끝난 지 얼마 안 됐고 빈 구간이 있을 때만 다시 읽는다', () => {
  expect(canRecordGrow({ endedAt: null, gaps: [] }, 0)).toBe(true);
  expect(canRecordGrow({ endedAt, gaps: [gap] }, minutesLater(1))).toBe(true);
  expect(canRecordGrow({ endedAt, gaps: [] }, minutesLater(1))).toBe(false);
  expect(canRecordGrow({ endedAt, gaps: [gap] }, minutesLater(31))).toBe(false);
});
