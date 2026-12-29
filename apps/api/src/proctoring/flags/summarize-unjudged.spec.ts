import type { ProctoringFlag } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { summarizeUnjudged } from './summarize-unjudged.js';

const START = Date.parse('2026-12-29T09:00:00.000Z');

function createFlag(
  type: ProctoringFlag['type'],
  startSeconds: number,
  endSeconds: number,
  verdict: ProctoringFlag['verdict'] = null,
): ProctoringFlag {
  const startedAt = new Date(START + startSeconds * 1000).toISOString();
  return {
    key: `${type}:${startedAt}`,
    type,
    channel: null,
    startedAt,
    endedAt: new Date(START + endSeconds * 1000).toISOString(),
    repeats: null,
    verdict,
  };
}

test('판단하지 않은 장면만 종류마다 묶어 수와 길이를 센다', () => {
  const longest = createFlag('window-left', 20, 50);
  const turned = createFlag('head-turned', 0, 6);
  const pick = ({ key, startedAt, endedAt }: ProctoringFlag) => ({
    key,
    startedAt,
    endedAt,
  });
  expect(
    summarizeUnjudged([
      turned,
      createFlag('window-left', 10, 14),
      longest,
      createFlag('window-left', 60, 160, 'ok'),
      createFlag('different-face', 70, 100, 'suspicious'),
    ]),
  ).toEqual([
    {
      type: 'window-left',
      count: 2,
      sceneCount: 2,
      totalMs: 34_000,
      longest: pick(longest),
    },
    {
      type: 'head-turned',
      count: 1,
      sceneCount: 1,
      totalMs: 6000,
      longest: pick(turned),
    },
  ]);
});

test('모두 판단했으면 비어 있다', () => {
  expect(summarizeUnjudged([createFlag('no-face', 0, 20, 'ok')])).toEqual([]);
});

test('되풀이한 장면은 하나씩 세고, 사이의 시간은 길이에 넣지 않는다', () => {
  const repeats = [
    createFlag('window-left', 0, 2),
    createFlag('window-left', 100, 103),
    createFlag('window-left', 200, 201),
  ].map(({ startedAt, endedAt }) => ({ startedAt, endedAt }));
  const repeated = { ...createFlag('window-left', 0, 201), repeats };
  expect(summarizeUnjudged([repeated])).toEqual([
    {
      type: 'window-left',
      count: 3,
      sceneCount: 1,
      totalMs: 6000,
      longest: { key: repeated.key, ...repeats[1] },
    },
  ]);
});
