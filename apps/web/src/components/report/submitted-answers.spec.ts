import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { desktopAccess } from '../solver/desktop-client';
import { loadValue, persist } from '../solver/attempt-store';
import { createStudio } from '../solver/solver';
import { getAnswerTarget, readAnswers, saveAnswers } from './submitted-answers';

vi.mock('../solver/desktop-client', () => ({ desktopAccess: vi.fn() }));
vi.mock('../solver/attempt-store', () => ({
  loadValue: vi.fn(),
  persist: vi.fn(),
}));
const draft = {
  studio: createStudio(),
  submittedAt: 7,
  usedSeconds: 20,
  answers: null,
};
const owner = 'alice';
const sample = '1001';

beforeEach(() => {
  vi.stubGlobal('sessionStorage', {
    removeItem: vi.fn(),
    setItem: vi.fn(),
    getItem: vi.fn(() => JSON.stringify(['데모'])),
  });
  vi.mocked(desktopAccess).mockResolvedValue({ owner, providers: [] });
  vi.mocked(loadValue).mockResolvedValue(draft);
  vi.mocked(persist).mockResolvedValue(true);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

test('계정이 바뀌거나 로그인 세션이 종료되면 다른 저장소에 답을 쓰지 않는다', async () => {
  const target = await getAnswerTarget(sample, true);
  expect(target).toEqual({ owner, problemId: sample, submittedAt: 7 });
  for (const next of ['bob', null]) {
    vi.mocked(desktopAccess).mockResolvedValue({ owner: next, providers: [] });
    await expect(saveAnswers(target!, ['답'])).rejects.toThrow('계정');
  }
  expect(loadValue).toHaveBeenCalledTimes(1);
  expect(persist).not.toHaveBeenCalled();
  expect(sessionStorage.setItem).not.toHaveBeenCalled();
});

test('새 제출과 이미 답한 제출을 덮어쓰지 않고 현재 제출 시각만 전달한다', async () => {
  const target = await getAnswerTarget('abc', false);
  vi.mocked(loadValue)
    .mockResolvedValueOnce({ ...draft, submittedAt: 8 })
    .mockResolvedValueOnce({ ...draft, answers: ['이전 답'] });
  expect(await saveAnswers(target!, ['답'])).toBe(false);
  expect(await saveAnswers(target!, ['답'])).toBe(false);
  expect(await saveAnswers(target!, ['답'])).toBe(true);
  expect(persist).toHaveBeenCalledTimes(1);
  expect(persist).toHaveBeenCalledWith(
    owner,
    'project-c:submission:abc',
    { ...draft, answers: ['답'] },
    7,
  );
});

test('기존 문제도 로그인 상태에서는 탭에 남아 있는 데모 답변을 읽지 않는다', async () => {
  vi.mocked(loadValue)
    .mockResolvedValueOnce({ ...draft, answers: ['내 답변'] })
    .mockResolvedValue(null);
  expect(await readAnswers(sample)).toEqual(['내 답변']);
  expect(await readAnswers(sample)).toBeNull();
  expect(await getAnswerTarget(sample, true)).toBeNull();
  expect(sessionStorage.getItem).not.toHaveBeenCalled();
});

test('익명 사용자의 기존 문제에서만 탭에 답변을 저장한다', async () => {
  vi.mocked(desktopAccess).mockResolvedValue({ owner: null, providers: [] });
  const target = await getAnswerTarget(sample, true);
  expect(await saveAnswers(target!, ['데모'])).toBe(true);
  expect(sessionStorage.setItem).toHaveBeenCalledWith(
    'practice-answers:1001',
    JSON.stringify(['데모']),
  );
  expect(await readAnswers(sample)).toEqual(['데모']);
  expect(loadValue).not.toHaveBeenCalled();
  expect(persist).not.toHaveBeenCalled();
});
