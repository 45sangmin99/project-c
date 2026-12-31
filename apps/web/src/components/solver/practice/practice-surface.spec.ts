import { expect, test } from 'vitest';
import {
  freePracticeHref,
  hasStudioPreview,
  isFreePractice,
  practiceStudio,
} from './practice-surface';

test('무신사 자유 연습과 홈 바로가기는 실제 응시를 만들지 않고 3단 IDE를 연다', () => {
  expect(practiceStudio('musinsa')).toBe('/musinsa-flow/index.html#practice');
  expect(hasStudioPreview('/problems/musinsa')).toBe(true);
  expect(hasStudioPreview('/problems/another')).toBe(false);
  expect(freePracticeHref('musinsa')).toBe('/problems/musinsa/solve?preview=1');
  expect(freePracticeHref('musinsa', 'version', 'active')).toBe(
    '/problems/musinsa/solve?preview=1',
  );
  expect(isFreePractice({})).toBe(true);
  expect(isFreePractice({ version: 'v1' })).toBe(true);
  expect(isFreePractice({ preview: '1' })).toBe(true);
});

test('감독 준비 완료와 명시적인 응시 복귀, 다른 문제의 버전은 유지한다', () => {
  expect(isFreePractice({ prepared: '1' })).toBe(false);
  expect(isFreePractice({ attempt: 'active' })).toBe(false);
  expect(practiceStudio('another')).toBeUndefined();
  expect(freePracticeHref('another', 'version')).toBe(
    '/problems/another/solve?version=version',
  );
  expect(freePracticeHref('another', 'version', 'active')).toBe(
    '/problems/another/solve?attempt=active',
  );
});
