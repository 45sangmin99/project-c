import { afterEach, expect, it, vi } from 'vitest';
import { chooseHiringTool } from './hiring-tool-call';

const key = 'fake-raon-key';
const tools = [
  {
    type: 'function',
    function: { name: 'preview_move', parameters: { type: 'object' } },
  },
];
const signal = new AbortController().signal;
const input = {
  question: '서류 500등까지 AI 평가로 옮기고 상위 100명에게 우수자 메모',
  selectedCount: 0,
};
const args = { top: 500, memoTop: 100, memo: '우수자' };
const call = {
  id: 'call-1',
  type: 'function',
  function: { name: 'preview_move', arguments: JSON.stringify(args) },
};

function mockReply(calls: unknown[], finish = 'tool_calls') {
  const fetch = vi.fn(async () =>
    Response.json({
      choices: [{ finish_reason: finish, message: { tool_calls: calls } }],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

it('제공된 함수로 단일 도구 호출을 요청하고 이동 인원과 메모 인원을 보존한다', async () => {
  const fetch = mockReply([call]);
  expect(await chooseHiringTool(key, signal, tools, input)).toEqual({
    name: 'preview_move',
    arguments: args,
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    'https://raon-api.krafton.ai/v1/chat/completions',
    expect.objectContaining({
      signal,
      redirect: 'error',
      cache: 'no-store',
      headers: expect.objectContaining({ Authorization: 'Bearer ' + key }),
    }),
  );
  const [, options] = vi.mocked(globalThis.fetch).mock.calls[0];
  const body = String(options?.body);
  expect(body).not.toContain(key);
  expect(JSON.parse(body)).toMatchObject({
    tools,
    tool_choice: 'required',
    stream: false,
    messages: [
      { role: 'system' },
      { role: 'user', content: JSON.stringify(input) },
    ],
  });
});

it.each([
  { reason: '호출 없음', calls: [] },
  { reason: '여러 호출', calls: [call, call] },
  { reason: '중단된 호출', calls: [call], finish: 'length' },
  {
    reason: '미등록 함수',
    calls: [{ ...call, function: { name: 'send_mail', arguments: '{}' } }],
  },
  ...['null', '[]', '{', JSON.stringify({ memo: key })].map((value) => ({
    reason: '잘못된 인자 ' + value,
    calls: [{ ...call, function: { ...call.function, arguments: value } }],
  })),
])('$reason 응답은 실행하지 않는다', async (example) => {
  mockReply(example.calls, 'finish' in example ? example.finish : undefined);
  await expect(chooseHiringTool(key, signal, tools, input)).rejects.toThrow();
});

it('HTTP 실패 시 오류 본문을 노출하지 않는다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('upstream error', { status: 429 })),
  );
  await expect(chooseHiringTool(key, signal, tools, input)).rejects.toThrow(
    '채용 도구를 선택하지 못했습니다.',
  );
});
