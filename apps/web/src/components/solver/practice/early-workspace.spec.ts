import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api } from './api';
import {
  createEarly,
  preparationCheckMs,
  scheduleRelease,
  shouldPrepareEarly,
  workspaceProgress,
} from './early-workspace';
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

const current = { problemId: 'musinsa', attemptId: 'a1', notice: null };

test('안내에서 준비 완료를 확인한 응시는 상태를 다시 조회하지 않고 입장한다', async () => {
  await openWorkspace('a1', undefined, true);
  expect(paths).toEqual(['/a1/enter']);
});

test('준비 마지막 단계만 빠르게 확인하고 대기열과 입장 후에는 조회를 줄인다', () => {
  const pending = { phase: 'preparing', message: '' } as const;
  expect(preparationCheckMs(pending)).toBe(3000);
  expect(preparationCheckMs({ ...pending, stage: 'placing' })).toBe(3000);
  expect(preparationCheckMs({ ...pending, stage: 'downloading' })).toBe(1000);
  expect(preparationCheckMs({ ...pending, stage: 'connecting' })).toBe(500);
  expect(
    preparationCheckMs({ phase: 'ready', attemptId: 'a1', message: '' }),
  ).toBe(15000);
});

test.each(['placing', 'downloading', 'connecting'] as const)(
  '서버의 %s 단계에서는 진행도만 표시하고 입장할 수 없다',
  (stage) => {
    const progress = workspaceProgress('musinsa', 'a1', {
      ...current,
      state: 'PREPARING',
      preparing: { stage, since: NOW },
    });
    expect(progress).toMatchObject({ phase: 'preparing', stage });
    expect(progress).not.toHaveProperty('attemptId');
  },
);

test('준비된 현재 응시만 열고 대기·복구·종료 상태나 다른 응시는 열지 않는다', () => {
  for (const state of ['READY', 'RUNNING'] as const) {
    expect(
      workspaceProgress('musinsa', 'a1', { ...current, state }),
    ).toMatchObject({ phase: 'ready', attemptId: 'a1' });
  }
  for (const state of [
    'QUEUED',
    'RECOVERING',
    'SAVING',
    'AWAY',
    'INVALIDATED',
    'ABANDONED',
    'SUBMITTING',
    'SUBMITTED',
    'INCOMPLETE',
  ] as const) {
    expect(
      workspaceProgress('musinsa', 'a1', { ...current, state }),
    ).not.toHaveProperty('attemptId');
  }
  const ready = { ...current, state: 'READY' } as const;
  expect(workspaceProgress('another', 'a1', ready).phase).toBe('failed');
  expect(workspaceProgress('musinsa', 'a2', ready).phase).toBe('failed');
});

test('장치 확인 중에는 기다리고 과제 소개가 열릴 때 새 응시 환경을 준비한다', () => {
  const setup = {
    hasConsented: true,
    isResuming: false,
    hasGuide: true,
    hasOpenedGuide: false,
  };
  expect(shouldPrepareEarly(setup)).toBe(false);
  expect(shouldPrepareEarly({ ...setup, hasGuide: false })).toBe(true);
  const intro = { ...setup, hasOpenedGuide: true };
  expect(shouldPrepareEarly(intro)).toBe(true);
  expect(shouldPrepareEarly({ ...intro, hasConsented: false })).toBe(false);
  expect(shouldPrepareEarly({ ...intro, isResuming: true })).toBe(false);
  expect(shouldPrepareEarly({ ...intro, isResuming: undefined })).toBe(false);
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
