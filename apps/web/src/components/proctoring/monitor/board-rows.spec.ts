import type { MonitoredAttempt, UnjudgedScenes } from '@project-c/contracts';
import { expect, test } from 'vitest';
import {
  createBoardRows,
  describeBoard,
  describeLastFlag,
  describeSince,
  describeTime,
  keepOrder,
  listSuspicious,
  matchesFilter,
  shortenScenes,
} from './board-rows';

const NOW = Date.parse('2026-12-28T10:00:00.000Z');
const minutesAgo = (minutes: number) =>
  new Date(NOW - minutes * 60_000).toISOString();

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
  unjudgedScenes: [],
  areFilesClosed: false,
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
    createAttempt('e', { issues: [{ type: 'no-face', since: null }] }),
    createAttempt('f'),
    createAttempt('g', { state: 'left' }),
  ]);

  expect(rows.map(({ applicant }) => applicant.id).join('')).toBe('ecfgdba');
  expect(rows.at(-1)?.attempt).toBeNull();
});

const createScenes = (
  type: UnjudgedScenes['type'],
  count = 1,
  seconds = 5,
): UnjudgedScenes => ({
  type,
  count,
  totalMs: count * seconds * 1000,
  longest: {
    key: `${type}:1`,
    startedAt: new Date(0).toISOString(),
    endedAt: new Date(seconds * 1000).toISOString(),
  },
});

test('응시가 끝났어도 확인할 장면이 있으면 지금 문제가 있는 사람보다 위에 온다', () => {
  const rows = createBoardRows(createApplicants('abcdefg'), [
    createAttempt('a', { issues: [{ type: 'phone-lost', since: null }] }),
    createAttempt('b', { unjudgedScenes: [createScenes('recording-gap')] }),
    createAttempt('c', { unjudgedScenes: [createScenes('head-turned', 9)] }),
    createAttempt('d', { unjudgedScenes: [createScenes('window-left', 4)] }),
    createAttempt('e', {
      state: 'ended',
      unjudgedScenes: [createScenes('different-face')],
    }),
    createAttempt('f', {
      unjudgedScenes: [
        createScenes('window-left', 4),
        createScenes('head-turned'),
      ],
    }),
    // 판단을 마쳤다.
    createAttempt('g', { flagCount: 5 }),
  ]);

  expect(rows.map(({ applicant }) => applicant.id).join('')).toBe('efdcabg');
  expect(describeBoard(rows)).toBe('확인할 지원자 4명, 장면 19개');
  const list = (filter: Parameters<typeof matchesFilter>[1]) =>
    rows
      .filter((row) => matchesFilter(row, filter))
      .map(({ applicant }) => applicant.id)
      .join('');
  expect(list('suspicious')).toBe('efdc');
  expect(list('in-progress')).toBe('fdcabg');
  expect(list('connection')).toBe('ab');
  expect(list('all')).toBe('efdcabg');
});

test('확인할 장면이 없으면 그렇게 알린다', () => {
  expect(
    describeBoard(
      createBoardRows(createApplicants('ab'), [createAttempt('a')]),
    ),
  ).toBe('지금 확인할 장면이 없습니다');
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
  [0, '방금'],
  [0.5, '30초 전'],
  [2.2, '2분 전'],
  [130, '2시간 전'],
  [60 * 50, '2일 전'],
])('마지막 장면이 끝난 지 %s분이면 "%s"', (minutes, text) => {
  const flag = {
    type: 'window-left',
    startedAt: minutesAgo(minutes + 1),
    endedAt: minutesAgo(minutes),
  } as const;
  expect(describeLastFlag(flag, NOW)).toBe(text);
});

test('문제가 여럿이면 새로 생긴 사람이 맨 위에 오고, 누르려는 동안에는 순서를 지킨다', () => {
  const troubled = (token: string, minutes: number) =>
    createAttempt(token, {
      issues: [
        { type: 'phone-camera-off', since: null },
        { type: 'window-left', since: minutesAgo(minutes) },
      ],
    });
  const applicants = createApplicants('abc');
  const list = (rows: ReturnType<typeof createBoardRows>) =>
    rows.map(({ applicant }) => applicant.id).join('');
  const rows = createBoardRows(applicants, [
    troubled('a', 3),
    createAttempt('b'),
    troubled('c', 1),
  ]);

  expect(list(rows)).toBe('cab');
  expect(list(keepOrder(rows, ['b', 'a', 'c']))).toBe('bac');
});

test('문제가 이어진 시간을 적고, 언제부터인지 모르면 적지 않는다', () => {
  const describe = (since: string | null) =>
    describeSince({ type: 'phone-lost', since }, NOW);
  expect(describe(minutesAgo(0.2))).toBe('12초째');
  expect(describe(minutesAgo(3.7))).toBe('3분째');
  // 서버보다 이 컴퓨터가 조금 빠를 수 있다.
  expect(describe(minutesAgo(-1))).toBe('1초째');
  expect(describe(null)).toBeNull();
});

test('카드에는 먼저 볼 두 종류만 남기고 나머지는 몇 종류인지 센다', () => {
  const shorten = (...types: UnjudgedScenes['type'][]) => {
    const { shown, hiddenCount } = shortenScenes(
      listSuspicious(
        createAttempt('a', {
          unjudgedScenes: types.map((type) => createScenes(type)),
        }),
      ),
    );
    return [...shown.map(({ type }) => type), hiddenCount];
  };

  expect(
    shorten('head-turned', 'no-face', 'monitor-added', 'different-face'),
  ).toEqual(['different-face', 'monitor-added', 2]);
  expect(shorten('head-turned', 'no-face')).toEqual([
    'no-face',
    'head-turned',
    0,
  ]);
});

test('되풀이한 것을 묶은 장면은 판단할 장면 하나로 센다', () => {
  const repeated: MonitoredAttempt['unjudgedScenes'][number] = {
    type: 'window-left',
    count: 4,
    sceneCount: 1,
    totalMs: 10_000,
    longest: {
      key: 'window-left:repeated:a',
      startedAt: minutesAgo(20),
      endedAt: minutesAgo(19),
    },
  };
  expect(
    describeBoard(
      createBoardRows(createApplicants('a'), [
        createAttempt('a', { unjudgedScenes: [repeated] }),
      ]),
    ),
  ).toBe('확인할 지원자 1명, 장면 1개');
});
