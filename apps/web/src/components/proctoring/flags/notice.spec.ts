import type { ProctoringEvent, ProctoringFlag } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { createEventNotice, pickFaceNotices } from './notice';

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

const createFlag = (
  type: ProctoringFlag['type'],
  start: number,
  end: number,
): ProctoringFlag => ({
  key: `${type}:${at(start)}`,
  type,
  channel: null,
  startedAt: at(start),
  endedAt: at(end),
  verdict: null,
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

test('얼굴 장면은 새로 생기거나 길어졌을 때만 알린다', () => {
  const pick = (
    flags: ProctoringFlag[],
    noticedEnds: Parameters<typeof pickFaceNotices>[1],
    now: number,
  ) => pickFaceNotices(flags, noticedEnds, START + now * 1000);

  const first = pick([createFlag('no-face', 5, 20)], new Map(), 23);
  expect(first.notices.map(({ id }) => id)).toEqual(['no-face']);
  const same = pick([createFlag('no-face', 5, 20)], first.noticedEnds, 26);
  expect(same.notices).toEqual([]);

  const longer = pick(
    [createFlag('no-face', 5, 30), createFlag('multiple-faces', 31, 36)],
    same.noticedEnds,
    40,
  );
  expect(longer.notices.map(({ id }) => id)).toEqual([
    'no-face',
    'multiple-faces',
  ]);
});

test('분석이 밀려 늦게 안 장면과 얼굴이 아닌 장면은 알리지 않는다', () => {
  const flags = [
    createFlag('no-face', 5, 20),
    createFlag('recording-gap', 70, 85),
  ];
  expect(pickFaceNotices(flags, new Map(), START + 90_000).notices).toEqual([]);
});
