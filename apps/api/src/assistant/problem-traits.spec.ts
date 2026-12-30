import { DEFAULT_PROBLEM_TRAITS } from '@project-c/database';
import { expect, test } from 'vitest';
import type { Practice } from './practice-library.js';
import { checkConditions } from './problem-traits.js';

const practices = [
  'babybilly-service',
  'postmath-meetup',
  'supalead-tracking',
  'untagged',
].map((id): Practice => ({
  id,
  title: id,
  client: '',
  job: '',
  request: '',
  audience: '',
  keywords: [],
  timeLimitMinutes: null,
  text: '',
  workspace: null,
  traits: DEFAULT_PROBLEM_TRAITS.get(id),
}));
const check = (...words: string[]) =>
  checkConditions(practices, words).map(
    ({ condition, problemIds }) => `${condition}: ${problemIds.join(', ')}`,
  );

test('다르게 부르는 말도 같은 조건으로 알아듣고 채우는 문제를 확정한다', () => {
  for (const word of ['래빗엠큐', 'RabbitMQ', '메시지 브로커']) {
    expect(check(word)).toEqual(['메시지 큐: babybilly-service']);
  }
  expect(check('백엔드 개발자')).toEqual([
    '백엔드 직무: babybilly-service, postmath-meetup',
  ]);
  expect(check('설계서')).toEqual(['문서 제출: supalead-tracking']);
});

test('짧은 이름은 다른 말의 일부로 보지 않고, 모르는 말은 넘긴다', () => {
  expect(check('Go')).toEqual(['Go: postmath-meetup']);
  expect(check('Google')).toEqual([]);
  expect(check('발표 자료')).toEqual([]);
});

test('코드에 적은 태그의 이름과 별칭은 서로 겹치지 않는다', () => {
  const owners = new Map<string, string>();
  for (const { tags } of DEFAULT_PROBLEM_TRAITS.values()) {
    for (const { name, aliases } of tags) {
      for (const term of [name, ...aliases]) {
        const key = term.toLowerCase().replace(/[\s·.]/g, '');
        expect(owners.get(key) ?? name).toBe(name);
        owners.set(key, name);
      }
    }
  }
});
