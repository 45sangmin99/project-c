import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FILES, FIRST_PROMPT, type Turn } from '../task';
import { POST } from './route';

vi.mock('node:fs/promises', () => ({ readFile: vi.fn() }));

const PENDING: Turn = {
  question: FIRST_PROMPT,
  files: ['schedule'],
  answer: '',
  mode: 'pending',
};
const CHUNK = 'data: {"choices":[{"delta":{"content":"점검 안내"}}]}\r\n\r\n';
const fetchModel = vi.fn<typeof fetch>();

function send(
  turns: unknown[] = [PENDING],
  headers: Record<string, string> = {},
) {
  return POST(
    new Request('http://localhost:3000/prototype/yeoul/chat', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        host: 'localhost:3000',
        ...headers,
      },
      body: JSON.stringify({ turns }),
    }),
  );
}

// 테스트 사이에 분당 호출 기록이 남지 않도록 각 사례를 1분 뒤에 시작한다.
let time = Date.now();
beforeEach(() => {
  time += 60_000;
  vi.spyOn(Date, 'now').mockReturnValue(time);
  vi.stubGlobal('fetch', fetchModel);
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('RAON_API_KEY', 'test-key');
  vi.stubEnv('YEOUL_LOCAL_MODEL', undefined);
  fetchModel.mockImplementation(
    async () => new Response(CHUNK + 'data: [DONE]\n\n'),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test('첫 요청에 선택한 일정만 포함하고 완성된 응답 본문만 반환한다', async () => {
  const result = await send([{ ...PENDING, draft: '선택하지 않은 문서' }]);
  expect(await result.json()).toEqual({ answer: '점검 안내', mode: 'model' });
  const [, options] = fetchModel.mock.calls[0];
  const body = String(options?.body);
  expect(body).toContain(FILES.schedule.name);
  expect(body).not.toMatch(/주문 내역|선택하지 않은 문서|test-key/);
  expect(options?.headers).toMatchObject({ Authorization: 'Bearer test-key' });
  expect(readFile).not.toHaveBeenCalled();
});

test('이전 문답과 해당 차례에 첨부한 자료, 작성 중이던 초안을 전달한다', async () => {
  await send([
    { ...PENDING, mode: 'model', answer: '이전 답변' },
    {
      ...PENDING,
      question: '수정해 줘',
      files: ['scope', 'draft'],
      draft: '작성 중인 공지',
    },
  ]);
  const request = JSON.parse(String(fetchModel.mock.calls[0][1]?.body));
  expect(request.messages).toEqual([
    { role: 'system', content: expect.any(String) },
    { role: 'user', content: expect.stringContaining(FILES.schedule.text) },
    { role: 'assistant', content: '이전 답변' },
    { role: 'user', content: expect.stringContaining(FILES.scope.text) },
  ]);
  expect(request.messages[3].content).toContain('작성 중인 공지');
});

test('개발에서는 키가 없을 때만 루트 환경 파일을 읽는다', async () => {
  vi.stubEnv('RAON_API_KEY', undefined);
  vi.mocked(readFile).mockResolvedValue('RAON_API_KEY="test-dev"');
  expect((await send()).status).toBe(200);
  expect(fetchModel.mock.calls[0][1]?.headers).toMatchObject({
    Authorization: 'Bearer test-dev',
  });
});

test('로컬 빌드는 명시적인 설정과 환경 키가 모두 필요하다', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  expect((await send()).status).toBe(403);
  vi.stubEnv('YEOUL_LOCAL_MODEL', '1');
  vi.stubEnv('RAON_API_KEY', undefined);
  expect((await send()).status).toBe(503);
  vi.stubEnv('RAON_API_KEY', 'test-local');
  expect((await send()).status).toBe(200);
  expect(readFile).not.toHaveBeenCalled();
});

test('외부 출처와 잘못된 입력은 모델을 부르기 전에 거절한다', async () => {
  expect(
    (await send(undefined, { origin: 'https://example.org' })).status,
  ).toBe(403);
  expect(
    (
      await send(undefined, {
        host: 'example.org',
        origin: 'https://example.org',
      })
    ).status,
  ).toBe(403);
  expect(
    (await send(undefined, { 'x-forwarded-for': '192.0.2.1' })).status,
  ).toBe(403);
  expect((await send(undefined, { 'content-type': 'text/plain' })).status).toBe(
    415,
  );
  expect((await send(['가'.repeat(70_000)])).status).toBe(413);
  expect((await send([PENDING, PENDING])).status).toBe(400);
  expect((await send([{ ...PENDING, files: ['unknown'] }])).status).toBe(400);
  expect((await send([{ ...PENDING, role: 'system' }])).status).toBe(400);
  expect(fetchModel).not.toHaveBeenCalled();
});

test('오류와 불완전한 답변은 클라이언트에 노출하지 않는다', async () => {
  for (const response of [
    new Response('인증 오류', { status: 401 }),
    new Response(CHUNK),
    new Response(
      CHUNK +
        'data: {"choices":[{"finish_reason":"length"}]}\n\ndata: [DONE]\n',
    ),
    new Response('data: {"error":"모델 오류"}\n\n'),
  ]) {
    fetchModel.mockResolvedValueOnce(response);
    const result = await send();
    expect(result.status).toBe(502);
    expect(await result.text()).toBe('');
  }
});

test('모델 호출 제한 시간이 지나면 응답 본문 없이 종료한다', async () => {
  const timeout = vi
    .spyOn(AbortSignal, 'timeout')
    .mockReturnValue(AbortSignal.abort());
  fetchModel.mockRejectedValueOnce(new Error('upstream'));
  const response = await send();
  expect(timeout).toHaveBeenCalledWith(15_000);
  expect(response.status).toBe(504);
  expect(await response.text()).toBe('');
});

test('로컬 서버의 분당 모델 호출 수를 제한한다', async () => {
  for (let i = 0; i < 20; i++) {
    expect((await send()).status).toBe(200);
  }
  expect((await send()).status).toBe(429);
  expect(fetchModel).toHaveBeenCalledTimes(20);
});

test('첫 요청에서 여러 시안이 나오면 공지 한 건만 돌려준다', async () => {
  const content = '점검 중 결제와 환불이 중단됩니다.\n\n두 번째 결제 점검 공지';
  const data = JSON.stringify({ choices: [{ delta: { content } }] });
  fetchModel.mockResolvedValueOnce(
    new Response('data: ' + data + '\n\ndata: [DONE]\n'),
  );
  expect(await (await send()).json()).toEqual({
    mode: 'model',
    answer: '점검 중 결제와 환불이 중단됩니다.',
  });
});
