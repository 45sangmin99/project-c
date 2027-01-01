import { expect, test } from 'vitest';
import { projectEntries } from '../project-tree';
import { projectFiles, statementPath, validatePath } from './workspace-files';

const list = [
  { path: 'README.md', size: 20 },
  { path: 'src/main.ts', size: 501 },
  { path: 'PROBLEM.md', size: 1416 },
];

test('서버가 공개한 목록 안에서만 최초 지문을 선택한다', () => {
  expect(statementPath([])).toBeUndefined();
  expect(statementPath([{ path: 'src/README.md', size: 5 }])).toBeUndefined();
  expect(statementPath(list)).toBe('PROBLEM.md');
  expect(statementPath([list[0], { path: '문제 설명.md', size: 5 }])).toBe(
    '문제 설명.md',
  );
  expect(statementPath([{ path: 'Readme.md', size: 20 }])).toBe('Readme.md');
});

test('열지 않은 문서의 크기는 서버 값으로 표시하고 읽기만 한 파일은 변경으로 세지 않는다', () => {
  const files = projectFiles(
    list,
    { path: 'PROBLEM.md', text: '# 수강신청' },
    false,
  );
  expect(projectEntries(files, files, 'src', '')[0]).toMatchObject({
    path: 'src/main.ts',
    size: 501,
  });
  expect(files.filter((file) => file.text)).toHaveLength(1);
  expect(files.some((file) => file.modified)).toBe(false);
});

test('저장 전인 새 탭은 한 번만 보이고 서버 확인 뒤에는 변경 표시가 사라진다', () => {
  const draft = { path: 'src/new.ts', text: '한글' };
  const files = projectFiles(list, draft, true);
  expect(files.filter((f) => f.modified).map((f) => f.name)).toEqual([
    draft.path,
  ]);
  const saved = projectFiles(
    [...list, { path: draft.path, size: 6 }],
    draft,
    false,
  );
  expect(saved.filter((f) => f.name === draft.path)).toEqual([
    { name: draft.path, size: 6, text: draft.text, modified: false },
  ]);
});

test('새 파일은 실행기 경로 규칙을 따르고 기존 파일 또는 폴더를 덮어쓰지 않는다', () => {
  const files = projectFiles(list, { path: '', text: '' }, false);
  for (const path of [
    'src',
    'src/main.ts',
    'README.md/note.txt',
    '../a',
    '/root',
    'a//b',
    'a\\b',
    './a',
  ]) {
    expect(validatePath(path, files)).not.toBe('');
  }
  for (const path of ['src/Main.ts', 'Makefile', 'app/start', 'docs/설계.md']) {
    expect(validatePath(path, files)).toBe('');
  }
});
