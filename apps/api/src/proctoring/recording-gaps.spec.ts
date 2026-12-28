import type { RecordingChannel } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { findRecordingGaps } from './recording-gaps.js';

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000);
const segment = (
  channel: RecordingChannel,
  fromSeconds: number,
  toSeconds: number,
) => ({
  channel,
  startedAt: at(fromSeconds),
  durationMs: (toSeconds - fromSeconds) * 1000,
});
const gap = (channel: RecordingChannel, from: number, to: number) => ({
  channel,
  startedAt: at(from).toISOString(),
  endedAt: at(to).toISOString(),
});

test('영상이 이어지면 빈 구간이 없다', () => {
  const gaps = findRecordingGaps({
    startedAt: at(0),
    endedAt: at(20),
    channels: ['camera'],
    // 순서가 섞여 도착하고 조금 겹치거나 벌어져도 된다.
    segments: [segment('camera', 11, 19), segment('camera', 0.5, 10)],
  });

  expect(gaps).toEqual([]);
});

test('처음, 중간, 끝의 빈 구간을 종류별로 찾는다', () => {
  const gaps = findRecordingGaps({
    startedAt: at(0),
    endedAt: at(60),
    channels: ['camera', 'screen'],
    segments: [
      segment('camera', 5, 20),
      segment('camera', 30, 40),
      segment('screen', 0, 60),
    ],
  });

  expect(gaps).toEqual([
    gap('camera', 0, 5),
    gap('camera', 20, 30),
    gap('camera', 40, 60),
  ]);
});

test('영상이 하나도 없으면 전체가 빈 구간이다', () => {
  const gaps = findRecordingGaps({
    startedAt: at(0),
    endedAt: at(30),
    channels: ['screen'],
    segments: [],
  });

  expect(gaps).toEqual([gap('screen', 0, 30)]);
});

test('끝내지 않았으면 마지막 영상까지만 보고, 다른 영상이 30초 넘게 오지 않아야 빈 구간이다', () => {
  const find = (screenUntil: number) =>
    findRecordingGaps({
      startedAt: at(0),
      endedAt: null,
      channels: ['camera', 'screen'],
      segments: [segment('camera', 0, 60), segment('screen', 0, screenUntil)],
    });

  // 조각마다 도착하는 때가 조금씩 다르다.
  expect(find(40)).toEqual([]);
  expect(find(20)).toEqual([gap('screen', 20, 60)]);
});

test('휴대폰은 시작을 늦게 알므로 시작할 때만 조금 더 기다려 준다', () => {
  const gaps = findRecordingGaps({
    startedAt: at(0),
    endedAt: at(60),
    channels: ['screen', 'phone'],
    segments: [
      segment('screen', 3, 60),
      segment('phone', 3, 20),
      segment('phone', 23, 60),
    ],
  });

  expect(gaps).toEqual([gap('screen', 0, 3), gap('phone', 20, 23)]);
});

test('긴 조각 안에서 짧은 조각이 먼저 끝나도 빈 구간이 아니다', () => {
  const gaps = findRecordingGaps({
    startedAt: at(10),
    endedAt: at(20),
    channels: ['phone'],
    segments: [segment('phone', 10, 20), segment('phone', 14, 15)],
  });

  expect(gaps).toEqual([]);
});

test('끝난 뒤의 시간은 빈 구간으로 적지 않는다', () => {
  const gaps = findRecordingGaps({
    startedAt: at(0),
    endedAt: at(20),
    channels: ['phone'],
    segments: [segment('phone', 0, 12), segment('phone', 30, 31)],
  });

  expect(gaps).toEqual([gap('phone', 12, 20)]);
});
