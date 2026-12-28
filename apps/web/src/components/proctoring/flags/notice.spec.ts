import type { ProctoringEvent } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { createEventNotice } from './notice';

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

const createEvent = (
  type: ProctoringEvent['type'],
  endedAt: string | null,
): ProctoringEvent => ({
  id: '3f0c8f5e-1c56-4c5b-9a43-1f0f6f3b2a10',
  type,
  startedAt: at(0),
  endedAt,
});

test('창 이탈은 3초를 넘긴 뒤 돌아왔을 때만 알린다', () => {
  expect(createEventNotice(createEvent('window-left', null))).toBeNull();
  expect(createEventNotice(createEvent('window-left', at(3)))).toBeNull();
  expect(
    createEventNotice(createEvent('window-left', at(3.001)))?.message,
  ).toContain('3초 동안');
});

test('모니터는 연결했을 때 한 번 알린다', () => {
  expect(createEventNotice(createEvent('monitor-added', null))).not.toBeNull();
  expect(createEventNotice(createEvent('monitor-added', at(60)))).toBeNull();
});
