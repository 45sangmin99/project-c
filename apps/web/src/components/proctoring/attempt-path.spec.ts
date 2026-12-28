import { expect, test } from 'vitest';
import { decideOnPath, pickWatchedId } from './attempt-path';

const exam = { mode: 'exam', problemId: '1003' } as const;
const practice = { mode: 'practice', problemId: '1003' } as const;

test('시작하지 않고 준비 화면을 나가면 카메라를 끈다', () => {
  expect(decideOnPath('/problems/1003/prepare', null)).toBe('keep');
  expect(decideOnPath('/problems/1003', null)).toBe('release');
});

test('푸는 동안과 제출 후 질문까지 이어 간다', () => {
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

test('다른 시험을 끝내지 않고 준비하면 준비하는 감독의 휴대폰을 본다', () => {
  const prepared = { id: 'next' };
  const active = { id: 'previous', hasPhone: true };
  const prepare = '/problems/1005/prepare';

  expect(pickWatchedId(prepare, prepared, active)).toBe('next');
  expect(pickWatchedId('/problems/1003/solve', prepared, active)).toBe(
    'previous',
  );
  // 풀다가 준비 화면으로 돌아왔다.
  expect(pickWatchedId(prepare, null, active)).toBe('previous');
  expect(pickWatchedId(prepare, null, null)).toBeUndefined();
  expect(
    pickWatchedId('/problems/1003/solve', null, {
      ...active,
      hasPhone: false,
    }),
  ).toBeUndefined();
});
