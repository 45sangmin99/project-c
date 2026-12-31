import { expect, test } from 'vitest';
import {
  freePracticeHref,
  hasStudioPreview,
  isFreePractice,
  isNewWorkspacePractice,
  preparationHref,
  preparedSolveHref,
  practiceStudio,
  workspaceHref,
} from './practice-surface';

test('무신사 자유 연습과 홈 바로가기는 실제 응시를 만들지 않고 3단 IDE를 연다', () => {
  expect(practiceStudio('musinsa')).toBe('/musinsa-flow/index.html#practice');
  expect(hasStudioPreview('/problems/musinsa')).toBe(true);
  expect(hasStudioPreview('/problems/another')).toBe(false);
  expect(freePracticeHref('musinsa')).toBe('/problems/musinsa/solve?preview=1');
  expect(isFreePractice({})).toBe(true);
  expect(isFreePractice({ version: 'v1' })).toBe(true);
  expect(isFreePractice({ preview: '1' })).toBe(true);
});

test('가상환경은 예시를 거치지 않고 현재 응시 또는 공개된 버전으로 열린다', () => {
  expect(workspaceHref('musinsa')).toBe('/problems/musinsa/solve?workspace=1');
  expect(workspaceHref('musinsa', 'v2')).toBe(
    '/problems/musinsa/solve?workspace=1&version=v2',
  );
  expect(workspaceHref('musinsa', 'v2', 'ongoing')).toBe(
    '/problems/musinsa/solve?workspace=1&attempt=ongoing',
  );
  expect(isFreePractice({ workspace: '1', version: 'v2' })).toBe(false);
  expect(isFreePractice({ workspace: '1', attempt: 'ongoing' })).toBe(false);
  expect(isFreePractice({ workspace: '0' })).toBe(true);
  expect(workspaceHref('another', 'v1')).toBe(
    '/problems/another/solve?workspace=1&version=v1',
  );
});

test('감독 준비 완료와 명시적인 응시 복귀, 다른 문제의 버전은 유지한다', () => {
  expect(isFreePractice({ prepared: '1' })).toBe(false);
  expect(isFreePractice({ attempt: 'active' })).toBe(false);
  expect(practiceStudio('another')).toBeUndefined();
  expect(freePracticeHref('another')).toBe('/problems/another/solve?preview=1');
  expect(workspaceHref('another', 'version', 'active')).toBe(
    '/problems/another/solve?workspace=1&attempt=active',
  );
});

test('신규 가상환경 연습은 안내부터 시작하고, 예시·이어 풀기·안내 완료는 다시 준비하지 않는다', () => {
  expect(preparationHref('musinsa', 'v1', undefined, 'off')).toBe(
    '/problems/musinsa/prepare?version=v1&proctoring=off',
  );
  expect(isNewWorkspacePractice({ workspace: '1', version: 'v1' })).toBe(true);
  for (const query of [
    {},
    { version: 'v1' },
    { preview: '1' },
    { workspace: '1', attempt: 'active' },
    { workspace: '1', prepared: '1' },
    { workspace: '1', preview: '1' },
  ]) {
    expect(isNewWorkspacePractice(query)).toBe(false);
  }
});

test('안내 중 할당된 응시는 그대로 열고 할당 전에는 기존 버전 정보를 유지한다', () => {
  const start = '/problems/musinsa/solve?version=v1&prepared=1';
  expect(preparedSolveHref(start)).toBe(start);
  const held = '/problems/musinsa/solve?prepared=1&attempt=held';
  expect(preparedSolveHref(start, 'held')).toBe(held);
  expect(preparedSolveHref(held, 'other')).toBe(held);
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
