import type { MonitoredAttempt } from '@project-c/contracts';
import { expect, test } from 'vitest';
import {
  createBoardRows,
  describeBoard,
  describeLastFlag,
  describeTime,
} from './board-rows';

const NOW = '2026-12-28T10:00:00.000Z';
const minutesAgo = (minutes: number) =>
  new Date(Date.parse(NOW) - minutes * 60_000).toISOString();

const createAttempt = (
  inviteToken: string,
  changes: Partial<MonitoredAttempt> = {},
): MonitoredAttempt => ({
  inviteToken,
  state: 'in-progress',
  startedAt: minutesAgo(28),
  endedAt: null,
  issues: [],
  flagCount: 0,
  lastFlag: null,
  ...changes,
});
const createApplicants = (tokens: string) =>
  [...tokens].map((token) => ({
    id: token,
    name: token,
    inviteToken: token,
    state: 'not-started' as const,
  }));

test('문제가 있는 응시자가 맨 위에 오고, 같으면 목록의 순서를 지킨다', () => {
  const rows = createBoardRows(createApplicants('abcdefg'), [
    createAttempt('b', { state: 'ended' }),
    createAttempt('c'),
    createAttempt('d', { state: 'preparing', startedAt: null }),
    createAttempt('e', { issues: ['no-face'] }),
    createAttempt('f'),
    createAttempt('g', { state: 'left' }),
  ]);

  expect(rows.map(({ applicant }) => applicant.id).join('')).toBe('ecfgdba');
  expect(rows.at(-1)?.attempt).toBeNull();
  expect(describeBoard(rows)).toBe('응시 중 3명, 확인 필요 1명');
});

test('응시 중인 사람이 없거나 문제가 없으면 그렇게 알린다', () => {
  const applicants = createApplicants('ab');
  expect(describeBoard(createBoardRows(applicants, []))).toBe(
    '지금 응시 중인 지원자가 없습니다',
  );
  expect(describeBoard(createBoardRows(applicants, [createAttempt('a')]))).toBe(
    '응시 중 1명, 모두 이상 없음',
  );
});

test('응시 중이면 지난 시간을, 끝났으면 걸린 시간을 적는다', () => {
  expect(describeTime(createAttempt('a'), NOW, 90)).toBe('90분 중 28분');
  const ended = createAttempt('a', {
    state: 'ended',
    startedAt: minutesAgo(120),
    endedAt: minutesAgo(60),
  });
  expect(describeTime(ended, NOW, 90)).toBe('90분 중 60분');
  expect(describeTime(createAttempt('a', { state: 'left' }), NOW, 90)).toBe(
    null,
  );
});

test.each([
  [0, '창 이탈, 방금'],
  [0.5, '창 이탈, 30초 전'],
  [2.2, '창 이탈, 2분 전'],
  [130, '창 이탈, 2시간 전'],
  [60 * 50, '창 이탈, 2일 전'],
])('마지막 장면이 끝난 지 %s분이면 "%s"', (minutes, text) => {
  const flag = {
    type: 'window-left',
    startedAt: minutesAgo(minutes + 1),
    endedAt: minutesAgo(minutes),
  } as const;
  expect(describeLastFlag(flag, NOW)).toBe(text);
});
