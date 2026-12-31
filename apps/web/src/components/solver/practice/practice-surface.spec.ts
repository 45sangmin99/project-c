import { expect, test } from 'vitest';
import {
  freePracticeHref,
  preparationHref,
  preparedSolveHref,
  isNewPractice,
  practiceStudio,
} from './practice-surface';

test('연습모드는 감독 없이 안내를 열고 일반 풀이 링크를 예시로 바꾸지 않는다', () => {
  expect(preparationHref('musinsa', 'v1', undefined, 'off')).toBe(
    '/problems/musinsa/prepare?version=v1&proctoring=off',
  );
  expect(freePracticeHref('musinsa')).toBe('/problems/musinsa/solve');
  expect(freePracticeHref('musinsa', 'version', 'active')).toBe(
    '/problems/musinsa/solve?attempt=active',
  );
  expect(isNewPractice({})).toBe(true);
  expect(isNewPractice({ version: 'v1' })).toBe(true);
  expect(isNewPractice({ preview: '1' })).toBe(false);
  expect(practiceStudio('musinsa')).toBe('/musinsa-flow/index.html#practice');
});

test('안내 중 할당된 응시는 그대로 열고 할당 전에는 기존 버전 정보를 유지한다', () => {
  const start = '/problems/musinsa/solve?version=v1&prepared=1';
  expect(preparedSolveHref(start)).toBe(start);
  const held = '/problems/musinsa/solve?prepared=1&attempt=held';
  expect(preparedSolveHref(start, 'held')).toBe(held);
  expect(preparedSolveHref(held, 'other')).toBe(held);
});

test('감독 준비 완료와 명시적인 응시 복귀, 다른 문제의 버전은 유지한다', () => {
  expect(isNewPractice({ prepared: '1' })).toBe(false);
  expect(isNewPractice({ attempt: 'active' })).toBe(false);
  expect(practiceStudio('another')).toBeUndefined();
  expect(freePracticeHref('another', 'version')).toBe(
    '/problems/another/solve?version=version',
  );
  expect(freePracticeHref('another', 'version', 'active')).toBe(
    '/problems/another/solve?attempt=active',
  );
});

test('시험보기는 감독 준비를 먼저 열고 이어 풀 응시를 공개판보다 우선한다', () => {
  expect(preparationHref('musinsa')).toBe(
    '/problems/musinsa/prepare?proctoring=on',
  );
  expect(preparationHref('musinsa', 'v1')).toBe(
    '/problems/musinsa/prepare?version=v1&proctoring=on',
  );
  expect(preparationHref('musinsa', 'v2', 'active')).toBe(
    '/problems/musinsa/prepare?attempt=active&proctoring=on',
  );
});
