import { RAON_MODEL } from '@project-c/contracts/raon';
import { afterEach, expect, it, vi } from 'vitest';
import { chooseHomeTools } from './home-tool-call';

const key = 'fake-raon-key';
const signal = new AbortController().signal;
const input = {
  question:
    '토스 디자이너 준비하려고. 이번 주 공고와 기출, 내 풀이 기록과 역량을 보여 줘.',
  history: ['디자인 직무에 관심이 있어.'],
  catalog: {
    problems: [
      {
        id: 'toss-scheduling',
        client: '토스',
        job: '프로덕트 디자이너',
        title: '6명이 회의 일정을 잡는 경험을 설계해주세요',
      },
    ],
    companies: ['스러운스튜디오', '뷰티셀렉션'],
  },
};
const actions = [
  { name: 'search_jobs', arguments: { query: '토스', thisWeek: true } },
  { name: 'search_problems', arguments: { query: '토스' } },
  { name: 'practice_history', arguments: {} },
  { name: 'skill_summary', arguments: {} },
];
const tools = actions.map(({ name }) => ({
  type: 'function',
  function: { name, description: name, parameters: { type: 'object' } },
}));
const calls = actions.map((action, i) => ({
  id: 'call-' + i,
  type: 'function',
  function: { name: action.name, arguments: JSON.stringify(action.arguments) },
}));

function mockReply(toolCalls: unknown[], finish = 'tool_calls') {
  const request = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      choices: [{ finish_reason: finish, message: { tool_calls: toolCalls } }],
    }),
  );
  vi.stubGlobal('fetch', request);
  return request;
}

afterEach(() => vi.unstubAllGlobals());

it('복합 요청의 네 도구와 인자를 모델이 지정한 순서대로 보존한다', async () => {
  const request = mockReply(calls);
  expect(await chooseHomeTools(key, signal, tools, input)).toEqual(actions);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    'https://raon-api.krafton.ai/v1/chat/completions',
    expect.objectContaining({
      method: 'POST',
      signal,
      redirect: 'error',
      cache: 'no-store',
      headers: expect.objectContaining({ Authorization: 'Bearer ' + key }),
    }),
  );
  const body = String(request.mock.calls[0][1]?.body);
  expect(body).not.toContain(key);
  expect(JSON.parse(body)).toMatchObject({
    model: RAON_MODEL,
    tools,
    tool_choice: 'required',
    stream: false,
    messages: [
      { role: 'system' },
      { role: 'user', content: JSON.stringify(input) },
    ],
  });
});

it.each([1, 2, 3])(
  '도구 %i개를 반환하면 순서와 개수를 유지한다',
  async (count) => {
    mockReply(calls.slice(0, count));
    expect(await chooseHomeTools(key, signal, tools, input)).toEqual(
      actions.slice(0, count),
    );
  },
);

it('제공하지 않은 도구가 섞여 있으면 앞의 도구도 반환하지 않는다', async () => {
  mockReply(calls);
  await expect(
    chooseHomeTools(key, signal, tools.slice(0, 3), input),
  ).rejects.toThrow('현재 홈에서 사용할 수 없는 도구입니다.');
});

it.each([
  { reason: '호출 없음', list: [] },
  {
    reason: '상한을 넘긴 5개 호출',
    list: [...calls, { ...calls[0], id: 'call-5' }],
  },
  { reason: '중단된 호출', list: calls, finish: 'length' },
  { reason: '함수 외 호출', list: [{ ...calls[0], type: 'other' }] },
  ...[
    'null',
    '[]',
    'false',
    '42',
    '"문자열"',
    '{"잘못된 인자"',
    JSON.stringify({ query: key }),
  ].map((value) => ({
    reason: '유효하지 않은 인자 ' + value,
    list: [
      calls[1],
      { ...calls[0], function: { name: 'search_jobs', arguments: value } },
    ],
  })),
])('$reason 응답은 거부한다', async (example) => {
  mockReply(example.list, 'finish' in example ? example.finish : undefined);
  await expect(chooseHomeTools(key, signal, tools, input)).rejects.toThrow();
});

it.each([
  {
    status: 429,
    text: 'upstream-error',
    error: '홈 도구를 선택하지 못했습니다.',
  },
  {
    status: 200,
    text: '{"private-data":',
    error: '홈 도구 응답 형식이 올바르지 않습니다.',
  },
  {
    status: 200,
    text: 'x'.repeat(128 * 1024 + 1),
    error: '홈 도구 응답을 확인할 수 없습니다.',
  },
])(
  'HTTP $status 오류와 응답 원문을 노출하지 않는다',
  async ({ status, text, error }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(text, { status })),
    );
    await expect(chooseHomeTools(key, signal, tools, input)).rejects.toThrow(
      error,
    );
  },
);

it('이미 취소된 요청은 모델을 호출하지 않는다', async () => {
  const request = mockReply(calls);
  await expect(
    chooseHomeTools(key, AbortSignal.abort(), tools, input),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(request).not.toHaveBeenCalled();
});
