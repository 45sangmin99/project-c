import { expect, test } from 'vitest';
import { correctGoal } from './home-schema';

test('직무를 회사로 적은 목표만 바로잡는다', () => {
  for (const name of ['백엔드', '백엔드 개발자', 'AI 엔지니어', 'iOS', 'PM']) {
    expect(correctGoal({ company: name })).toEqual({ role: name });
  }
  expect(correctGoal({ company: '백엔드', role: '백엔드 개발자' })).toEqual({
    role: '백엔드 개발자',
  });
  for (const goal of [
    { company: '무신사' },
    { company: '토스', role: '프로덕트 디자이너' },
    { company: '디자인하우스' },
    { role: '백엔드' },
  ]) {
    expect(correctGoal(goal)).toEqual(goal);
  }
});
