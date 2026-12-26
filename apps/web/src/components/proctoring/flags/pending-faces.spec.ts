import type { UncheckedFaces } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { hasPendingFaces } from './pending-faces';

const endedAt = '2026-12-26T10:00:00.000Z';
const NOW = Date.parse(endedAt) + 60_000;
const createRange = (status: UncheckedFaces['status']) => ({
  startedAt: '2026-12-26T09:00:00.000Z',
  endedAt: '2026-12-26T09:00:10.000Z',
  status,
});

test('얼굴을 세는 중인 구간이 있는 동안만 기록을 다시 읽는다', () => {
  const pending = { endedAt, uncheckedFaces: [createRange('waiting')] };
  expect(hasPendingFaces(pending, NOW)).toBe(true);
  expect(hasPendingFaces(pending, NOW + 60 * 60 * 1000)).toBe(false);
  // 세다가 그만뒀거나 영상을 폐기한 구간은 기다려도 바뀌지 않는다.
  const stopped = [createRange('failed'), createRange('discarded')];
  expect(hasPendingFaces({ endedAt, uncheckedFaces: stopped }, NOW)).toBe(
    false,
  );
});
