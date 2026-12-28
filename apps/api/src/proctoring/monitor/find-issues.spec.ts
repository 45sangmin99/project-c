import { expect, test } from 'vitest';
import { findIssues } from './find-issues.js';

const START = Date.parse('2026-12-28T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000);
const since = (seconds: number) => at(seconds).toISOString();

type Facts = Parameters<typeof findIssues>[0];

/** 5분째에 본다. 바꾸지 않으면 모두 정상이다. */
const find = (changes: Partial<Facts>) =>
  findIssues(
    {
      computerSeenAt: at(298),
      recordingStoppedAt: null,
      faceAwayAt: null,
      phone: 'active',
      phoneSeenAt: at(299),
      windowLeftAt: null,
      monitorAddedAt: null,
      ...changes,
    },
    at(300),
  );

test('소식이 오고 있고 이어지는 일이 없으면 문제가 없다', () => {
  expect(find({})).toEqual([]);
  expect(find({ computerSeenAt: at(290) })).toEqual([]);
});

test('컴퓨터의 소식이 10초 넘게 없거나 녹화가 멈췄으면 끊긴 때부터 알린다', () => {
  expect(find({ computerSeenAt: at(289) })).toEqual([
    { type: 'computer-lost', since: since(289) },
  ]);
  expect(find({ recordingStoppedAt: at(295) })).toEqual([
    { type: 'computer-lost', since: since(295) },
  ]);
});

test('컴퓨터가 끊기면 마지막으로 알린 창과 얼굴은 알리지 않고 휴대폰은 알린다', () => {
  expect(
    find({
      computerSeenAt: at(200),
      faceAwayAt: at(190),
      windowLeftAt: at(100),
      phone: 'lost',
      phoneSeenAt: at(210),
    }),
  ).toEqual([
    { type: 'computer-lost', since: since(200) },
    { type: 'phone-lost', since: since(210) },
  ]);
});

test('이어지고 있는 이탈, 모니터, 얼굴 없음을 시작한 때와 함께 급한 순서로 알린다', () => {
  expect(
    find({
      faceAwayAt: at(280),
      windowLeftAt: at(290),
      monitorAddedAt: at(299),
      phone: 'camera-off',
      phoneSeenAt: null,
    }),
  ).toEqual([
    { type: 'phone-camera-off', since: null },
    { type: 'monitor-added', since: since(299) },
    { type: 'window-left', since: since(290) },
    { type: 'no-face', since: since(280) },
  ]);
});

test('창을 잠깐 벗어난 것은 알리지 않는다', () => {
  expect(find({ windowLeftAt: at(297) })).toEqual([]);
});
