import { expect, test } from 'vitest';
import { findIssues } from './find-issues.js';

const START = Date.parse('2026-12-28T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000);

type Facts = Parameters<typeof findIssues>[0];

/** 5분째에 본다. 바꾸지 않으면 모두 정상이다. */
const find = (changes: Partial<Facts>, now = at(300)) =>
  findIssues(
    {
      startedAt: at(0),
      latestSegments: [
        { channel: 'screen', uploadedAt: at(290), faceCounts: null },
        { channel: 'camera', uploadedAt: at(290), faceCounts: [1, 1, 1, 1] },
      ],
      phone: 'active',
      openEvents: [],
      ...changes,
    },
    now,
  );
const camera = (faceCounts: (number | null)[], uploadedAt = at(290)) =>
  ({ channel: 'camera', uploadedAt, faceCounts }) as const;
const screen = {
  channel: 'screen',
  uploadedAt: at(290),
  faceCounts: null,
} as const;

test('영상이 오고 있고 이어지는 일이 없으면 문제가 없다', () => {
  expect(find({})).toEqual([]);
});

test('화면과 웹캠 가운데 하나라도 40초 넘게 오지 않으면 컴퓨터가 끊긴 것으로 본다', () => {
  expect(find({ latestSegments: [screen] })).toEqual(['computer-lost']);
  expect(
    find({ latestSegments: [screen, camera([1, 1, 1], at(259))] }),
  ).toEqual(['computer-lost']);
  // 막 시작해 첫 조각이 아직 오지 않았다.
  expect(find({ latestSegments: [] }, at(20))).toEqual([]);
});

test('컴퓨터가 끊기면 마지막으로 알린 창과 얼굴은 알리지 않고 휴대폰은 알린다', () => {
  expect(
    find({
      latestSegments: [screen, camera([0, 0, 0], at(200))],
      openEvents: [{ type: 'window-left', startedAt: at(100) }],
      phone: 'lost',
    }),
  ).toEqual(['computer-lost', 'phone-lost']);
});

test('이어지고 있는 이탈, 모니터, 얼굴 없음을 함께 알린다', () => {
  expect(
    find({
      latestSegments: [screen, camera([1, 0, 0, 0])],
      openEvents: [
        { type: 'window-left', startedAt: at(290) },
        { type: 'monitor-added', startedAt: at(299) },
      ],
      phone: 'camera-off',
    }),
  ).toEqual(['phone-camera-off', 'monitor-added', 'window-left', 'no-face']);
});

test('잠깐 벗어났거나 얼굴이 돌아왔거나 세지 못했으면 알리지 않는다', () => {
  expect(
    find({ openEvents: [{ type: 'window-left', startedAt: at(298) }] }),
  ).toEqual([]);
  expect(find({ latestSegments: [screen, camera([0, 0, 0, 1])] })).toEqual([]);
  expect(find({ latestSegments: [screen, camera([0, 0, null])] })).toEqual([]);
  expect(find({ latestSegments: [screen, camera([0, 0])] })).toEqual([]);
});
