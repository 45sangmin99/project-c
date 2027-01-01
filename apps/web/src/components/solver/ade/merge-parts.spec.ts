import { expect, it } from 'vitest';
import { conflictsIn, countLeft, resolve } from './merge-parts';
import type { MergePlan } from './use-git';

const plan: MergePlan = {
  branch: 'side',
  ours: 'a',
  theirs: 'b',
  paths: [],
  files: [
    {
      kind: 'text',
      path: 'README.md',
      parts: [
        { lines: ['제목'] },
        { ours: ['1'], base: ['0'], theirs: ['2'] },
        { lines: ['가운데'] },
        { ours: [], base: ['x'], theirs: ['y'] },
      ],
    },
    { kind: 'deleted', path: 'old.txt', ours: 'x', theirs: null },
  ],
};

it('모두 고른 뒤에만 파일의 내용을 만든다', () => {
  const keys = plan.files.flatMap(conflictsIn).map(({ key }) => key);
  expect(keys).toHaveLength(3);
  const half = {
    [keys[0]]: { kind: 'both' },
    [keys[1]]: { kind: 'ours' },
  } as const;
  expect(countLeft(plan, half)).toBe(1);
  expect(resolve(plan, half)).toBeNull();
  expect(resolve(plan, { ...half, [keys[2]]: { kind: 'theirs' } })).toEqual({
    'README.md': { text: '제목\n1\n2\n가운데\n' },
    'old.txt': { side: 'theirs' },
  });
  const edited = { kind: 'edit', text: '직접\n고침\n' } as const;
  expect(
    resolve(plan, {
      ...half,
      [keys[1]]: edited,
      [keys[2]]: { kind: 'ours' },
    })?.['README.md'],
  ).toEqual({ text: '제목\n1\n2\n가운데\n직접\n고침\n' });
});
