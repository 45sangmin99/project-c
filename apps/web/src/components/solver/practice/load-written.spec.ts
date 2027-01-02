import { afterEach, expect, test, vi } from 'vitest';
import { loadWritten } from './load-written';
afterEach(() => vi.unstubAllGlobals());
const path = '/example/analysis/written';
const initial = { state: 'written', officeEnabled: true, materialNumber: 2 };
const question = {
  ...initial,
  officeQuestion: '어떤 선택을 했나요?',
  officeToken: 'a'.repeat(64),
};
test('제출 화면이 겹쳐 열려도 버튼 없이 한 번만 질문을 준비한다', async () => {
  const send = vi.fn(async (_url: string, init: RequestInit) =>
    Response.json(init.method === 'POST' ? question : initial),
  );
  vi.stubGlobal('fetch', send);
  const open = () => loadWritten(path, new AbortController().signal);
  expect(await Promise.all([open(), open()])).toEqual([question, question]);
  expect(
    send.mock.calls.filter(
      ([, options]) => options.body === JSON.stringify({ officePrepare: true }),
    ),
  ).toHaveLength(1);
});
test.each([{ state: 'written' }, question])(
  '다른 과제나 이미 받은 질문에는 출제 요청을 보내지 않는다',
  async (value) => {
    const send = vi.fn(async () => Response.json(value));
    vi.stubGlobal('fetch', send);
    expect(await loadWritten(path, new AbortController().signal)).toEqual(
      value,
    );
    expect(send).toHaveBeenCalledTimes(1);
  },
);
test('출제 실패 후에는 다시 요청할 수 있다', async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json(initial))
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(Response.json(initial))
    .mockResolvedValueOnce(Response.json(question));
  vi.stubGlobal('fetch', send);
  const open = () => loadWritten(path, new AbortController().signal);
  await expect(open()).rejects.toThrow('offline');
  expect(await open()).toEqual(question);
});
