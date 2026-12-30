import { expect, test } from 'vitest';
import { decideOnPath } from '../components/proctoring/attempt-path';
import { createRehearsalHref, hasRehearsal, shouldRehearse } from './rehearsal';

const ORIGIN = 'http://localhost';

test('시연 주소로 들어오면 작업 공간 대신 시연 화면을 연다', () => {
  const url = new URL(createRehearsalHref('musinsa'), ORIGIN);

  expect(hasRehearsal('musinsa')).toBe(true);
  expect(
    shouldRehearse('musinsa', url.searchParams.get('rehearsal') ?? undefined),
  ).toBe(true);
});

test('자유 연습과 다른 문제는 실제 작업 공간을 연다', () => {
  expect(shouldRehearse('musinsa', undefined)).toBe(false);
  expect(hasRehearsal('toss-scheduling')).toBe(false);
  expect(shouldRehearse('toss-scheduling', 'on')).toBe(false);
});

test('시연 화면에서도 연습 감독을 이어 간다', () => {
  const { pathname } = new URL(createRehearsalHref('musinsa'), ORIGIN);

  expect(
    decideOnPath(pathname, { mode: 'practice', problemId: 'musinsa' }),
  ).toBe('keep');
});
