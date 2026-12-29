import { test, expect } from 'vitest';
import { findSampleProblem } from '../../app/sample-problems';
import { applyEdits } from './ide-assistant';
import { ANSWER, createStudio, STATEMENT } from './solver';
const sample = findSampleProblem('1007');
if (!sample) throw new Error('missing problem');
const problem = { ...sample, agent: 'Codex' };
const before = createStudio();
const included = new Set([ANSWER]);
const edit = { name: ANSWER, text: '답안' };
test('기존 파일 수정과 새 코드 파일 생성을 함께 적용한다', () => {
  const extra = { name: 'src/main.py', text: 'print(1)' };
  expect(applyEdits(problem, before, before, [edit, extra], included)).toEqual([
    edit,
    { name: 'notes.md', text: '' },
    extra,
  ]);
});
test('사용자가 편집한 파일, 문제 원문과 작업 공간 밖 경로를 덮어쓰지 않는다', () => {
  expect(
    applyEdits(
      problem,
      before,
      { ...before, files: [{ name: ANSWER, text: '직접 편집' }] },
      [edit],
      included,
    ),
  ).toBeNull();
  for (const name of [STATEMENT, '../bad', '/tmp/file', ANSWER]) {
    expect(
      applyEdits(
        problem,
        before,
        before,
        [edit, { name, text: 'x' }],
        included,
      ),
    ).toBeNull();
  }
});
