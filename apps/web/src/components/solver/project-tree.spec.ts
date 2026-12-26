import { expect, test } from 'vitest';
import { projectEntries } from './project-tree';

const editable = [
  { name: 'app/src/Main.ts', text: '한글!' },
  { name: 'app/src/test10.ts', text: '' },
  { name: 'app/src/test2.ts', text: '' },
];
const files = [
  { name: '평가 기준.md', text: '' },
  { name: '문제 설명.md', text: '' },
  { name: 'app/README.md', text: '' },
  { name: 'apple/main.ts', text: '' },
  ...editable,
];

test('프로젝트 바로 아래의 폴더와 파일을 구분하고 직계 자식만 센다', () => {
  const entries = projectEntries(files, editable, '', '  ');
  expect(entries.map((entry) => entry.name)).toEqual([
    'app',
    'apple',
    '문제 설명.md',
    '평가 기준.md',
  ]);
  expect(entries[0]).toMatchObject({
    kind: 'folder',
    size: 2,
    readOnly: false,
  });
  expect(entries[1]).toMatchObject({ kind: 'folder', size: 1, readOnly: true });
});

test('하위 폴더의 파일은 숫자 순으로 정렬하고 UTF-8 바이트 수를 표시한다', () => {
  const entries = projectEntries(files, editable, 'app/src', '');
  expect(entries.map((entry) => entry.name)).toEqual([
    'Main.ts',
    'test2.ts',
    'test10.ts',
  ]);
  expect(entries[0]).toEqual({
    path: 'app/src/Main.ts',
    name: 'Main.ts',
    kind: 'file',
    size: 7,
    readOnly: false,
  });
});

test('하위 폴더에서도 파일별 읽기 전용 표시를 유지한다', () => {
  expect(projectEntries(files, editable, 'app', '')).toMatchObject([
    { path: 'app/src', readOnly: false },
    { path: 'app/README.md', readOnly: true },
  ]);
});

test('검색은 현재 경로 아래 파일과 폴더 이름에만 적용한다', () => {
  expect(projectEntries(files, editable, 'app', ' main ')).toMatchObject([
    { path: 'app/src/Main.ts' },
  ]);
  expect(projectEntries(files, editable, '', 'SRC')).toMatchObject([
    { path: 'app/src', size: 3 },
  ]);
  expect(projectEntries(files, editable, 'apple', 'test')).toEqual([]);
});
