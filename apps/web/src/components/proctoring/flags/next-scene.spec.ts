import { expect, test } from 'vitest';
import type { PlaybackScene } from '../playback';
import { findNextUnjudged } from './next-scene';

const scenes = ['a', 'b', 'c', 'd'].map((key): PlaybackScene => ({
  key,
  type: 'window-left',
  channel: null,
  verdict: null,
  repeats: null,
  startMs: 0,
  endMs: 1000,
}));
const findAfter = (judgedKey: string, judged: string) =>
  findNextUnjudged(scenes, judgedKey, ({ key }) => judged.includes(key))?.key;

test('뒤에서 판단하지 않은 장면을 찾고, 없으면 처음부터 찾는다', () => {
  expect(findAfter('a', 'a')).toBe('b');
  expect(findAfter('b', 'bc')).toBe('d');
  expect(findAfter('d', 'ad')).toBe('b');
  expect(findAfter('c', 'abcd')).toBeUndefined();
});
