import type { UnjudgedScenes } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { describeScenes, getPriority, sortScenes } from './scene-priority';

const createScenes = (
  type: UnjudgedScenes['type'],
  count = 1,
  seconds = 5,
): UnjudgedScenes => ({
  type,
  count,
  totalMs: count * seconds * 1000,
  longest: {
    key: `${type}:1`,
    startedAt: new Date(0).toISOString(),
    endedAt: new Date(seconds * 1000).toISOString(),
  },
});

test.each([
  ['다른 얼굴', createScenes('different-face'), 'first'],
  ['두 명 이상', createScenes('multiple-faces'), 'first'],
  ['모니터 추가', createScenes('monitor-added'), 'first'],
  ['짧은 창 이탈 두 번', createScenes('window-left', 2, 5), 'reference'],
  ['짧은 창 이탈 세 번', createScenes('window-left', 3, 5), 'first'],
  ['긴 창 이탈 한 번', createScenes('window-left', 1, 30), 'first'],
  ['고개 돌림 여러 번', createScenes('head-turned', 9, 20), 'reference'],
  ['얼굴 없음', createScenes('no-face', 1, 600), 'reference'],
  [
    '짧은 녹화 끊김 여러 번',
    createScenes('recording-gap', 9, 20),
    'connection',
  ],
  ['긴 녹화 끊김', createScenes('recording-gap', 1, 60), 'reference'],
] as const)('%s의 순서', (_, scenes, priority) => {
  expect(getPriority(scenes)).toBe(priority);
});

test('먼저 볼 장면이 앞에 온다', () => {
  expect(
    sortScenes([
      createScenes('window-left'),
      createScenes('recording-gap'),
      createScenes('head-turned'),
      createScenes('multiple-faces'),
      createScenes('different-face'),
    ]).map(({ type }) => type),
  ).toEqual([
    'different-face',
    'multiple-faces',
    'window-left',
    'head-turned',
    'recording-gap',
  ]);
});

test('횟수와 길이를 적고, 모니터 추가는 길이를 적지 않는다', () => {
  expect(describeScenes(createScenes('window-left', 4, 47))).toBe(
    '창 이탈 4번, 모두 3분 8초',
  );
  expect(describeScenes(createScenes('different-face', 1, 30))).toBe(
    '다른 얼굴 1번, 30초',
  );
  expect(describeScenes(createScenes('monitor-added', 2, 60))).toBe(
    '모니터 추가 2번',
  );
});
