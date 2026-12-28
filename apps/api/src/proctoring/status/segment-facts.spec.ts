import type { RecordingChannel } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { canChangeFlags } from './segment-facts.js';

const START = Date.parse('2026-12-28T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000);
const session = {
  startedAt: at(0),
  endedAt: null,
  channels: ['camera'] as RecordingChannel[],
};

const segment = (channel: 'camera' | 'screen' | 'phone', seconds: number) => ({
  channel,
  startedAt: at(seconds),
  durationMs: 10_000,
  faceCounts: null,
  faceSimilarity: null,
});
const camera = (
  seconds: number,
  faceCounts: (number | null)[] | null = [1, 1],
  faceSimilarity: number | null = 0.7,
) => ({ ...segment('camera', seconds), faceCounts, faceSimilarity });

test('앞에 이어지는 정상 조각은 다시 계산하지 않는다', () => {
  const nearby = [segment('camera', 90), segment('screen', 90)];
  expect(canChangeFlags(camera(100.5), nearby, session)).toBe(false);
  // 얼굴을 세거나 비교하지 못한 것은 의심 장면이 아니다.
  expect(canChangeFlags(camera(100, [null, 1], null), nearby, session)).toBe(
    false,
  );
  expect(canChangeFlags(camera(1), [], session)).toBe(false);
});

test('얼굴이 없거나 여럿이거나 다르게 보이면 다시 계산한다', () => {
  const nearby = [segment('camera', 90)];
  for (const unusual of [
    camera(100, [1, 0]),
    camera(100, [2, 1]),
    camera(100, [1, 1], 0.1),
  ]) {
    expect(canChangeFlags(unusual, nearby, session)).toBe(true);
  }
});

test('얼굴이 없던 앞의 조각과 겹치면 다시 계산한다', () => {
  const absent = camera(90, [0, 0]);
  expect(canChangeFlags(camera(99.7), [absent], session)).toBe(true);
  expect(canChangeFlags(camera(100), [absent], session)).toBe(false);
});

test('빈 구간이 생기거나 메워지거나, 다른 영상이 오지 않고 있으면 다시 계산한다', () => {
  expect(canChangeFlags(camera(100), [segment('camera', 80)], session)).toBe(
    true,
  );
  const around = [segment('camera', 90), segment('camera', 110)];
  expect(canChangeFlags(camera(100), around, session)).toBe(true);

  const linked = segment('camera', 90);
  const withPhone = { ...session, channels: ['camera', 'phone'] as const };
  const afterPhone = (seconds: number) =>
    canChangeFlags(camera(100), [linked, segment('phone', seconds)], withPhone);
  // 휴대폰의 조각은 조금 늦게 올 수 있다.
  expect(afterPhone(80)).toBe(false);
  expect(afterPhone(60)).toBe(true);
  expect(canChangeFlags(camera(100), [linked], withPhone)).toBe(true);
  // 웹캠이 한참 밀렸다가 왔다.
  expect(afterPhone(125)).toBe(true);
});

test('끝난 뒤에 늦게 온 조각은 항상 다시 계산한다', () => {
  expect(
    canChangeFlags(camera(100), [segment('camera', 90)], {
      ...session,
      endedAt: at(110),
    }),
  ).toBe(true);
});
