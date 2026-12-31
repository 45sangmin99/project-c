import { expect, it } from 'vitest';
import {
  compareLines,
  countChanges,
  createHunks,
  splitLines,
} from './line-diff';

it('견준 결과로 앞뒤 내용을 그대로 되살릴 수 있다', () => {
  let seed = 7;
  const random = (max: number) =>
    (seed = (seed * 1103515245 + 12345) % 2147483648) % max;
  for (let round = 0; round < 300; round++) {
    const make = () =>
      Array.from({ length: random(9) }, () => 'abcd'[random(4)]);
    const [before, after] = [make(), make()];
    const lines = compareLines(before, after);
    const pick = (kind: 'added' | 'removed') =>
      lines.filter((line) => line.kind !== kind).map((line) => line.text);
    expect(pick('added')).toEqual(before);
    expect(pick('removed')).toEqual(after);
  }
});

it('바뀐 곳의 앞뒤 세 줄만 묶고 줄 번호를 붙인다', () => {
  const before = Array.from({ length: 30 }, (_, n) => String(n));
  const after = before.with(5, 'x').toSpliced(20, 1);
  const lines = compareLines(before, after);
  expect(countChanges(lines)).toEqual({ added: 1, removed: 2 });
  const hunks = createHunks(lines);
  expect(hunks.map((hunk) => [hunk.start, hunk.lines.length])).toEqual([
    [3, 8],
    [18, 7],
  ]);
  expect(splitLines('')).toEqual([]);
  expect(splitLines('a\n\n')).toEqual(['a', '']);
});
