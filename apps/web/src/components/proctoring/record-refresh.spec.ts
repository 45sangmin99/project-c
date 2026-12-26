import { expect, test } from 'vitest';
import { canRecordGrow } from './record-refresh';

const endedAt = '2026-12-26T09:00:00.000Z';
const minutesLater = (minutes: number) =>
  Date.parse(endedAt) + minutes * 60_000;
const files = {
  status: 'kept',
  expiresAt: '2027-01-09T09:00:00.000Z',
} as const;
const gap = { channel: 'phone', startedAt: endedAt, endedAt } as const;

test('끝나지 않았거나, 끝난 지 얼마 안 됐고 빈 구간이 있을 때만 다시 읽는다', () => {
  expect(canRecordGrow({ endedAt: null, gaps: [], files }, 0)).toBe(true);
  expect(canRecordGrow({ endedAt, gaps: [gap], files }, minutesLater(1))).toBe(
    true,
  );
  expect(canRecordGrow({ endedAt, gaps: [], files }, minutesLater(1))).toBe(
    false,
  );
  expect(canRecordGrow({ endedAt, gaps: [gap], files }, minutesLater(31))).toBe(
    false,
  );
});

test('폐기하는 중이면 다 지울 때까지, 폐기했으면 더 읽지 않는다', () => {
  const record = { endedAt: null, gaps: [gap] };
  const reason = 'expired';
  const deleting = { status: 'deleting', reason } as const;
  const deleted = { status: 'deleted', reason, deletedAt: endedAt } as const;
  expect(canRecordGrow({ ...record, files: deleting }, 0)).toBe(true);
  expect(canRecordGrow({ ...record, files: deleted }, 0)).toBe(false);
});
