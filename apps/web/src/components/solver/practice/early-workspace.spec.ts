import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api } from './api';
import { createEarly, scheduleRelease } from './early-workspace';
import { openWorkspace } from './open-workspace';

vi.mock('./api', () => ({ api: vi.fn() }));

const NOW = '2026-12-29T10:00:00.000Z';
let paths: string[];
/** 서버가 돌려줄 응시 */
let attempt: { problemId: string; state: string; prepareUntil: string | null };

beforeEach(() => {
  vi.useFakeTimers();
  paths = [];
  attempt = { problemId: 'game-ops', state: 'PREPARING', prepareUntil: null };
  vi.mocked(api).mockImplementation(async (path) => {
    paths.push(path);
    return { attemptId: 'a1', serverTime: NOW, ...attempt } as never;
  });
});

afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
});

test('풀지 않고 나가면 잠시 뒤에 미리 만든 환경을 지운다', async () => {
  scheduleRelease('game-ops', createEarly('game-ops', undefined));
  await vi.advanceTimersByTimeAsync(9000);
  expect(paths).toEqual(['']);

  await vi.advanceTimersByTimeAsync(1000);
  expect(paths).toEqual(['', '/a1', '/a1/release']);
});

test('같은 문제의 준비 화면으로 곧 돌아오면 지우지 않고 이어 쓴다', async () => {
  scheduleRelease('game-ops', createEarly('game-ops', undefined));
  await createEarly('game-ops', undefined);
  await vi.runAllTimersAsync();

  expect(paths).toEqual(['', '']);
});

test('다른 문제를 준비하면 앞의 환경을 먼저 지우고 만든다', async () => {
  scheduleRelease('game-ops', createEarly('game-ops', undefined));
  await createEarly('allra-basket', undefined);

  expect(paths).toEqual(['', '/a1', '/a1/release', '']);
});

test('서버가 다른 문제의 진행 중인 응시를 돌려줬으면 지우지 않는다', async () => {
  attempt.problemId = 'allra-basket';
  scheduleRelease('game-ops', createEarly('game-ops', undefined));
  await vi.runAllTimersAsync();

  expect(paths).toEqual(['', '/a1']);
});

test.each([
  ['미리 만든 환경', 'READY', '2026-12-29T10:12:00.000Z', true],
  [
    '아직 준비하는 미리 만든 환경',
    'PREPARING',
    '2026-12-29T10:14:00.000Z',
    true,
  ],
  ['바로 시작한 환경', 'PREPARING', null, false],
  ['이미 로그인 시간을 재는 환경', 'READY', '2026-12-29T10:05:00.000Z', false],
  ['푸는 중인 환경', 'RUNNING', null, false],
])(
  '풀이 화면이 %s을 열면 로그인 시간을 새로 재는지: %s, %s → %s',
  async (_, state, prepareUntil, isEntered) => {
    attempt = { problemId: 'game-ops', state, prepareUntil };
    await openWorkspace('a1');

    expect(paths).toEqual(isEntered ? ['/a1', '/a1/enter'] : ['/a1']);
  },
);
