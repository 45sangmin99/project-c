import type { FoundObject } from '@project-c/contracts';
import { expect, test } from 'vitest';
import {
  type CheckedFrame,
  listFoundInClip,
  pickClutteredFrames,
} from './surroundings-frames';

const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
const createFrame = (
  atMs: number,
  scores: readonly number[] | null,
): CheckedFrame => ({
  atMs,
  photo: new Blob(),
  foundObjects:
    scores?.map((score): FoundObject => ({ name: 'object', score, box })) ??
    null,
});

test('이어진 장면 가운데 가장 뚜렷한 것을 나온 순서대로 네 장까지 고른다', () => {
  const frames = [
    createFrame(1000, [0.5]),
    createFrame(2000, [0.9]),
    createFrame(4000, []),
    createFrame(5000, [0.6]),
    createFrame(8000, [0.7]),
    createFrame(11_000, [0.4]),
    createFrame(14_000, [0.8]),
  ];

  expect(pickClutteredFrames(frames).map(({ atMs }) => atMs)).toEqual([
    2000, 5000, 8000, 14_000,
  ]);
});

test('찾은 것마다 나온 시각을 적고, 한 장면도 확인하지 못했으면 null이다', () => {
  const found = listFoundInClip([
    createFrame(1000, null),
    createFrame(3000, [0.6, 0.5]),
  ]);

  expect(found).toMatchObject([
    { score: 0.6, atMs: 3000 },
    { score: 0.5, atMs: 3000 },
  ]);
  expect(listFoundInClip([createFrame(1000, [])])).toEqual([]);
  expect(listFoundInClip([createFrame(1000, null)])).toBeNull();
  expect(listFoundInClip([])).toBeNull();
});
