import type { CreateProctoringSession } from '@project-c/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  createSession,
  deleteSession,
  findPhoneStatus,
  findSession,
  RequestError,
  startSession,
} from './proctoring-api';

vi.mock('react', () => ({
  useSyncExternalStore: (_: unknown, getState: () => unknown) => getState(),
}));
vi.mock('./proctoring-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./proctoring-api')>()),
  createSession: vi.fn(),
  deleteSession: vi.fn(async () => undefined),
  findPhoneStatus: vi.fn(),
  findSession: vi.fn(),
  startSession: vi.fn(),
}));
vi.mock('./upload-store', () => ({
  readEndings: async () => [],
  readSegments: async () => [],
}));

const FIRST_ID = '019b5a00-0000-7000-8000-000000000001';
const SECOND_ID = '019b5a00-0000-7000-8000-000000000002';
const practice: CreateProctoringSession = {
  mode: 'practice',
  problemId: '1003',
  inviteToken: null,
};
const createResponse = (id: string) => ({
  id,
  mode: 'practice' as const,
  startedAt: null,
  endedAt: null,
  serverTime: '2026-12-26T09:00:00.000Z',
});

/** 새로고침한 것처럼 모듈의 상태를 처음으로 되돌린다. sessionStorage는 남는다. */
function reload(): Promise<typeof import('./proctoring-session')> {
  vi.resetModules();
  return import('./proctoring-session');
}

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('reportError', vi.fn());
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.mocked(createSession)
    .mockResolvedValueOnce(createResponse(FIRST_ID))
    .mockResolvedValueOnce(createResponse(SECOND_ID));
  vi.mocked(findSession).mockImplementation(async (id) => createResponse(id));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.mocked(createSession).mockReset();
});

test('동시에 여러 번 준비해도 감독을 하나만 만든다', async () => {
  const proctoring = await reload();

  await Promise.all([
    proctoring.prepareProctoring(practice),
    proctoring.prepareProctoring(practice),
  ]);

  expect(createSession).toHaveBeenCalledOnce();
  expect(proctoring.useProctoring().prepared?.id).toBe(FIRST_ID);
});

test('준비 화면을 새로고침해도 같은 감독을 이어 쓴다', async () => {
  await (await reload()).prepareProctoring(practice);

  const proctoring = await reload();
  expect(proctoring.hasPreparation(practice)).toBe(true);
  await proctoring.prepareProctoring(practice);

  expect(proctoring.useProctoring().prepared?.id).toBe(FIRST_ID);
  expect(createSession).toHaveBeenCalledOnce();
});

test('준비하던 감독이 지워졌거나 다른 문제면 새로 만든다', async () => {
  await (await reload()).prepareProctoring(practice);
  vi.mocked(findSession).mockRejectedValueOnce(new RequestError(404));
  const proctoring = await reload();
  await proctoring.prepareProctoring(practice);
  expect(proctoring.useProctoring().prepared?.id).toBe(SECOND_ID);
  expect(deleteSession).not.toHaveBeenCalled();

  vi.mocked(createSession).mockResolvedValueOnce(createResponse(FIRST_ID));
  await proctoring.prepareProctoring({ ...practice, problemId: '1005' });
  expect(proctoring.useProctoring().prepared?.id).toBe(FIRST_ID);
  expect(deleteSession).toHaveBeenCalledExactlyOnceWith(SECOND_ID);
});

test('준비한 감독을 시작하고, 지워졌으면 다시 준비하게 한다', async () => {
  const proctoring = await reload();
  await expect(proctoring.startProctoring(practice)).rejects.toThrow();
  await proctoring.prepareProctoring(practice);
  vi.mocked(startSession).mockRejectedValueOnce(new RequestError(404));
  await expect(proctoring.startProctoring(practice)).rejects.toThrow();
  expect(proctoring.useProctoring().prepared).toBeNull();

  await proctoring.prepareProctoring(practice);
  vi.mocked(startSession).mockResolvedValueOnce(createResponse(SECOND_ID));
  await proctoring.startProctoring(practice);

  const { active, prepared } = proctoring.useProctoring();
  expect(active?.id).toBe(SECOND_ID);
  expect(prepared).toBeNull();
  expect(proctoring.hasPreparation(practice)).toBe(false);
});

test('이 컴퓨터의 네트워크가 끊긴 것을 휴대폰이 끊긴 것으로 보지 않는다', async () => {
  vi.useFakeTimers();
  const proctoring = await reload();
  vi.mocked(findPhoneStatus)
    .mockResolvedValueOnce('active')
    .mockRejectedValueOnce(new TypeError('네트워크 끊김'))
    .mockResolvedValue('lost');

  const stop = proctoring.watchPhone(FIRST_ID);
  await vi.advanceTimersByTimeAsync(0);
  expect(proctoring.useProctoring().phone).toBe('active');
  await vi.advanceTimersByTimeAsync(2000);
  expect(findPhoneStatus).toHaveBeenCalledTimes(2);
  expect(proctoring.useProctoring().phone).toBe('active');
  await vi.advanceTimersByTimeAsync(2000);
  expect(proctoring.useProctoring().phone).toBe('lost');

  stop();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(findPhoneStatus).toHaveBeenCalledTimes(3);
  expect(proctoring.useProctoring().phone).toBeNull();
});
