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
  const proposal = {
    title: '성과표 검토',
    scenario: '집계 확인',
    instructions: '결과 제출',
    estimatedMinutes: 60,
    focusSkills: ['검증'],
    deliverables: ['보고서'],
    requirement: '합계 일치',
    resources: chat.resources,
    hiddenConditions: ['누락 두 건'],
    checks: ['원본', '합계', '정정', '검토'].map((label) => ({
      label,
      alternatives: [label],
    })),
  };
  api.mockResolvedValueOnce(reply(JSON.stringify(proposal)));
  const response = await call(inputs);
  expect(await response.json()).toEqual({ proposal });
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  api.mockResolvedValueOnce(
    reply(JSON.stringify({ ...proposal, focusSkills: ['없는역량'] })),
  );
  const rejected = await call(inputs);
  expect(rejected.status).toBe(502);
  expect(await rejected.text()).toBe('');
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
    api.mockResolvedValueOnce(reply('invalid'));
    expect((await call(inputs, origin)).status).toBe(502);
    expect(api).toHaveBeenCalledTimes(1);
  } finally {
    vi.doUnmock('../../../../lib/server/identity-config');
    vi.doUnmock('../../../../lib/server/identity');
    vi.doUnmock('../../../../lib/server/exams');
  }
});
