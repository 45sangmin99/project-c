import { expect, it } from 'vitest';
import { checkDeliverables } from './deliverables';

const rules = [
  { label: '코드', paths: ['src/a.js'] },
  { label: '테스트', paths: ['test/'], exclude: ['test/given.js'] },
  { label: '기록', paths: ['docs/a.md', 'a.md'] },
];
const statusOf = (files: readonly string[], touched?: readonly string[]) =>
  checkDeliverables(rules, files, touched && new Set(touched)).map(
    ({ status, file }) => [status, file],
  );

it('처음 받은 파일과 고친 파일을 구별한다', () => {
  const files = ['src/a.js', 'test/given.js'];
  expect(statusOf(files, [])).toEqual([
    ['given', 'src/a.js'],
    ['missing', undefined],
    ['missing', undefined],
  ]);
  expect(
    statusOf(
      [...files, 'test/new.js', 'a.md'],
      ['src/a.js', 'test/new.js', 'a.md'],
    ),
  ).toEqual([
    ['ready', 'src/a.js'],
    ['ready', 'test/new.js'],
    ['ready', 'a.md'],
  ]);
});

it('무엇이 달라졌는지 모르면 있는지만 본다', () => {
  expect(statusOf(['src/a.js'])[0]).toEqual(['ready', 'src/a.js']);
});
