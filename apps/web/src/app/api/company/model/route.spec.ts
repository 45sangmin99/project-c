import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { POST } from './route';

const inputs = {
  mode: 'proposal',
  jobRole: '마케팅',
  idealCandidate: '수치를 검증하는 사람',
};
const chat = {
  mode: 'chat',
  title: '성과 검토',
  instructions: '원본과 대조',
  question: '집계 방법은?',
  resources: [{ name: '과제.txt', content: '예시' }],
  history: [{ question: '확인했어?', answer: '예' }],
};
const api = vi.fn<typeof fetch>();

function reply(content: string): Response {
  return new Response(
    'data: ' +
      JSON.stringify({
        choices: [{ delta: { content }, finish_reason: 'stop' }],
      }) +
      '\n\ndata: [DONE]\n',
  );
}

function call(body: unknown, origin = 'http://localhost:3031') {
  return POST(
    new Request('http://localhost:3031/api/company/model', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        host: 'localhost:3031',
        origin,
      },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('RAON_API_KEY', 'test-only-key');
  vi.stubGlobal('fetch', api);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test('로컬 출처와 허용한 입력만 모델에 전달한다', async () => {
  expect((await call(inputs, 'https://external.invalid')).status).toBe(403);
  expect((await call({ ...inputs, applicants: ['가상'] })).status).toBe(400);
  expect((await call({ ...chat, criteria: [] })).status).toBe(400);
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('B2B_LOCAL_MODEL', undefined);
  expect((await call(inputs)).status).toBe(403);
  expect(api).not.toHaveBeenCalled();
});

test('과제 제안은 반환 규격을 검증하고 잘못된 응답은 노출하지 않는다', async () => {
  const generated = {
    title: '성과표 검토',
    scenario: '집계 확인',
    instructions: '결과 제출',
    estimatedMinutes: 60,
    focusSkills: ['검증'],
    deliverables: ['보고서'],
    requirement: '합계 일치',
    resources: [
      ...chat.resources,
      { name: '규칙', content: '합계 기준' },
      { name: '초안', content: '집계 결과' },
    ],

    checks: ['원본', '합계', '정정', '검토'].map((label) => ({
      label,
      source: 1,
      alternatives: [label],
    })),
  };
  const proposal = {
    ...generated,
    checks: generated.checks.map(({ label, alternatives }) => ({
      label,
      alternatives,
    })),
    hiddenConditions: generated.checks.map(
      (c) => c.label + ' — ' + c.label + ' (과제.txt)',
    ),
  };
  api.mockResolvedValueOnce(reply(JSON.stringify(generated)));
  const response = await call(inputs);
  expect(await response.json()).toEqual({ proposal });
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const payload = JSON.parse(String(api.mock.calls[0][1]?.body));
  expect(payload).toMatchObject({
    model: 'raon-1-mini',
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'assessment_proposal', strict: true },
    },
  });
  api
    .mockResolvedValueOnce(reply('invalid'))
    .mockResolvedValueOnce(reply(JSON.stringify(generated)));
  const retry = await call({
    ...inputs,
    guidance: '검증 절차를 포함해 주세요',
  });
  expect(await retry.json()).toEqual({ proposal });
  expect(api).toHaveBeenCalledTimes(3);
  api.mockResolvedValueOnce(
    reply(JSON.stringify({ ...generated, focusSkills: ['없는역량'] })),
  );
  api.mockResolvedValueOnce(reply('invalid'));
  const rejected = await call(inputs);
  expect(api).toHaveBeenCalledTimes(5);
  expect(rejected.status).toBe(502);
  expect(await rejected.text()).toBe('');
  const short = { ...generated, estimatedMinutes: 30 };
  api
    .mockResolvedValueOnce(
      reply(
        JSON.stringify({ ...short, deliverables: ['첫째', '둘째', '셋째'] }),
      ),
    )
    .mockResolvedValueOnce(reply(JSON.stringify(short)));
  const revised = await call({ ...inputs, guidance: '30분짜리로 변경' });
  expect(await revised.json()).toEqual({
    proposal: { ...proposal, estimatedMinutes: 30 },
  });
  expect(api).toHaveBeenCalledTimes(7);
});

test('대화 요청은 공개 자료와 기존 문답을 분리하고 최신 질문을 마지막에 둔다', async () => {
  api.mockResolvedValueOnce(reply('집계 열을 확인하세요.'));
  const response = await call(chat);
  expect(await response.json()).toEqual({
    answer: '집계 열을 확인하세요.',
    model: 'raon-1-mini',
  });
  const payload = String(api.mock.calls[0][1]?.body);
  expect(payload).not.toContain('test-only-key');
  expect(JSON.parse(payload).messages.slice(2)).toEqual([
    { role: 'user', content: '확인했어?' },
    { role: 'assistant', content: '예' },
    { role: 'user', content: '집계 방법은?' },
  ]);
});

test('배포 서버는 같은 출처의 기업 담당자에게만 과제 생성을 허용한다', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('B2B_COMPANY_RAON', '1');
  const origin = 'https://company.example';
  const currentUser = vi.fn();
  const findCompany = vi.fn();
  vi.doMock('../../../../lib/server/identity-config', () => ({
    getIdentityConfig: () => ({ origin }),
    canPost: (headers: Headers, allowed: string) =>
      headers.get('origin') === allowed,
  }));
  vi.doMock('../../../../lib/server/identity', () => ({ currentUser }));
  vi.doMock('../../../../lib/server/exams', () => ({ findCompany }));
  try {
    expect((await call(inputs, 'https://external.invalid')).status).toBe(403);
    expect((await call(inputs, origin)).status).toBe(403);
    currentUser.mockResolvedValue({ id: 'user' });
    findCompany.mockResolvedValue({ organizations: [] });
    expect((await call(inputs, origin)).status).toBe(403);
    findCompany.mockResolvedValue({ organizations: [{ id: 'company' }] });
    expect((await call(chat, origin)).status).toBe(403);
    api
      .mockResolvedValueOnce(reply('invalid'))
      .mockResolvedValueOnce(reply('invalid'));
    expect((await call(inputs, origin)).status).toBe(502);
    expect(api).toHaveBeenCalledTimes(2);
    const hiring = {
      mode: 'hiring',
      org: '00000000-0000-4000-8000-000000001000',
      title: '공채',
      description: '개발',
      idealCandidate: '협업',
      question: '면접 질문 제안',
      stages: [{ name: '서류', count: 3179 }],
      history: [],
    };
    expect((await call(hiring, origin)).status).toBe(403);
    findCompany.mockResolvedValue({ organizations: [{ id: hiring.org }] });
    expect(
      (await call({ ...hiring, people: [{ name: '지원자' }] }, origin)).status,
    ).toBe(400);
    api.mockResolvedValueOnce(reply('어떤 문제를 해결했나요?'));
    expect(await (await call(hiring, origin)).json()).toMatchObject({
      answer: '어떤 문제를 해결했나요?',
    });
  } finally {
    vi.doUnmock('../../../../lib/server/identity-config');
    vi.doUnmock('../../../../lib/server/identity');
    vi.doUnmock('../../../../lib/server/exams');
  }
});

test('기록 검색은 마스킹된 질문만 받고 검증된 검색 조건만 반환한다', async () => {
  const input = {
    mode: 'records',
    org: crypto.randomUUID(),
    question: '검색 로딩 속도 개선',
  };
  expect((await call({ ...input, applicants: ['지원서 원문'] })).status).toBe(
    400,
  );
  const filter = { terms: [['검색'], ['로딩', '응답 속도']] };
  api.mockResolvedValueOnce(reply(JSON.stringify(filter)));
  const result = await call(input);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual(filter);
  const payload = JSON.parse(String(api.mock.calls[0][1]?.body));
  expect(payload.response_format.json_schema.name).toBe('hiring_records');
  expect(payload.messages.at(-1).content).toBe(input.question);
  api.mockResolvedValueOnce(
    reply(JSON.stringify({ ...filter, action: 'accept' })),
  );
  expect((await call(input)).status).toBe(502);
});
