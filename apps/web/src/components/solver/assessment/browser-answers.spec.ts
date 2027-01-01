import { afterEach, expect, it, vi } from 'vitest';
import { browserAnswerStore } from './browser-answers';

const attemptId = 'c83256f7-e53e-43bd-85b3-df7336373921';
const initial = {
  files: [{ path: 'answers.txt', text: '\n\n' }],
  revision: 'a'.repeat(64),
};
const draft = {
  files: [{ path: 'answers.txt', text: '1\n\n' }],
  revision: 'b'.repeat(64),
};
const final = {
  files: [{ path: 'answers.txt', text: '1\n3\n2' }],
  revision: 'c'.repeat(64),
};
const receipt = { attemptId, state: 'SUBMITTING' };
const conflict = {
  code: 'ANSWER_CONFLICT',
  message: '답안이 변경됐어요.',
  retryable: false,
};

afterEach(() => vi.unstubAllGlobals());

it('앞선 자동 저장과 마지막 답안이 확정된 뒤에만 해당 버전으로 제출한다', async () => {
  const pending = Promise.withResolvers<Response>();
  const send = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json(final))
    .mockResolvedValueOnce(Response.json(receipt));
  vi.stubGlobal('fetch', send);
  const store = browserAnswerStore(attemptId, initial);
  const first = store.save(draft.files);
  const submit = store.save(final.files, true);
  await Promise.resolve();
  expect(send).toHaveBeenCalledTimes(1);
  pending.resolve(Response.json(draft));
  await first;
  await submit;
  expect(
    send.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))]),
  ).toEqual([
    [
      '/api/v1/attempts/' + attemptId + '/answers',
      { files: draft.files, revision: initial.revision },
    ],
    [
      '/api/v1/attempts/' + attemptId + '/answers',
      { files: final.files, revision: draft.revision },
    ],
    [
      '/api/v1/attempts/' + attemptId + '/submit',
      { stopActiveRun: false, confirmWarnings: true, revision: final.revision },
    ],
  ]);
});

it('다른 탭이 저장한 뒤에는 이미 대기 중인 수정과 제출도 차단한다', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(conflict, { status: 409 }));
  vi.stubGlobal('fetch', send);
  const store = browserAnswerStore(attemptId, initial);
  await Promise.all([
    expect(store.save(draft.files)).rejects.toMatchObject({
      code: 'ANSWER_CONFLICT',
    }),
    expect(store.save(final.files, true)).rejects.toMatchObject({
      code: 'ANSWER_CONFLICT',
    }),
  ]);
  expect(send).toHaveBeenCalledTimes(1);
});

it('저장 응답이 끊긴 뒤 이전 답안으로 되돌려도 서버 확인을 생략하지 않는다', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json(conflict, { status: 409 }));
  vi.stubGlobal('fetch', send);
  const store = browserAnswerStore(attemptId, initial);
  await expect(store.save(draft.files)).rejects.toThrow('offline');
  await expect(store.save(initial.files)).rejects.toMatchObject({
    code: 'ANSWER_CONFLICT',
  });
  expect(send).toHaveBeenCalledTimes(2);
});

it('저장 실패 후 다시 시도할 수 있고 제출 응답만 끊기면 같은 요청으로 재확인한다', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json(final))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json(receipt));
  vi.stubGlobal('fetch', send);
  const store = browserAnswerStore(attemptId, initial);
  await expect(store.save(final.files, true)).rejects.toThrow('offline');
  expect(send).toHaveBeenCalledTimes(1);
  await expect(store.save(final.files, true)).rejects.toThrow('offline');
  await store.save(final.files, true);
  expect(send).toHaveBeenCalledTimes(4);
  const keys = send.mock.calls
    .slice(-2)
    .map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'));
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
});
