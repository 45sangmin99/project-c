import { expect, test } from 'vitest';
import { decideOnPath } from './attempt-path';

const exam = { mode: 'exam', problemId: '1003' } as const;
const practice = { mode: 'practice', problemId: '1003' } as const;

test('시작하지 않고 준비 화면을 나가면 카메라를 끈다', () => {
  expect(decideOnPath('/problems/1003/prepare', null)).toBe('keep');
  expect(decideOnPath('/problems/1003', null)).toBe('release');
});

test('푸는 동안과 제출 후 질문까지 녹화한다', () => {
  for (const active of [exam, practice]) {
    expect(decideOnPath('/problems/1003/solve', active)).toBe('keep');
    expect(decideOnPath('/problems/1003/questions', active)).toBe('keep');
    expect(decideOnPath('/problems/1003/result', active)).toBe('finish');
  }
});

test('풀이를 벗어나면 연습은 끝내고 시험은 이어 간다', () => {
  expect(decideOnPath('/', practice)).toBe('finish');
  expect(decideOnPath('/problems/1005/solve', practice)).toBe('finish');
  expect(decideOnPath('/', exam)).toBe('keep');
});
