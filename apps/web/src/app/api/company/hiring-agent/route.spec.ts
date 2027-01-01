import { afterEach, expect, it, vi } from 'vitest';
import { loadHiringBoard } from '../../../../lib/server/hiring-board';
import { POST } from './route';

vi.mock('../../../../lib/server/hiring-board', () => ({
  loadHiringBoard: vi.fn(),
}));
vi.mock('../../../../lib/server/identity-config', () => ({
  canPost: () => false,
  getIdentityConfig: () => null,
}));
const org = crypto.randomUUID(),
  jobId = crypto.randomUUID();
const input = {
  org,
  jobId,
  question: '서류 심사 선두 두 분을 다음 AI 평가로 올려요',
  history: [],
  previous: [],
  excluded: [],
  selected: [],
  anonymous: false,
};
function request(body: unknown = input, site = 'same-origin') {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('RAON_API_KEY', 'test-key-for-hiring-route');
  return new Request('http://localhost:3487/api/company/hiring-agent', {
    method: 'POST',
    headers: {
      host: 'localhost:3487',
      origin: 'http://localhost:3487',
      'Sec-Fetch-Site': site,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('로컬에서도 세션과 공고 권한을 검증하고 클라이언트가 보낸 도구나 권한을 거부한다', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.mocked(loadHiringBoard).mockResolvedValue(null);
  expect((await POST(request(input, 'cross-site'))).status).toBe(403);
  expect(
    (await POST(request({ ...input, manage: true, tool: 'preview_move' })))
      .status,
  ).toBe(400);
  expect((await POST(request())).status).toBe(403);
  expect(loadHiringBoard).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});

it('모델이 직접 이동을 고르면 서버 공고에서 순위를 계산하고 미리보기만 반환한다', async () => {
  const people = [21, 92, 80].map((screeningScore, i) => ({
    id: crypto.randomUUID(),
    jobId,
    name: '지원자' + i,
    email: '',
    stage: '서류',
    revision: i,
    inviteId: null,
    screeningScore,
  }));
  const read = vi.fn();
  vi.mocked(loadHiringBoard).mockResolvedValue({
    job: {
      id: jobId,
      title: '채용',
      description: '',
      idealCandidate: '',
      stages: ['서류', 'AI 평가'],
      createdAt: '',
      closed: false,
      revision: 0,
      ownerId: null,
      reviewerId: null,
      planId: null,
      examId: null,
    },
    ctx: { people, entries: new Map(), selected: new Set(), state: () => '' },
    read,
    manage: true,
  });
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const { tools, messages } = JSON.parse(String(init.body));
    expect(
      tools.map((t: { function: { name: string } }) => t.function.name),
    ).toContain('preview_move');
    expect(JSON.stringify(messages)).not.toContain(people[1].id);
    return Response.json({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              {
                id: 'test',
                type: 'function',
                function: {
                  name: 'preview_move',
                  arguments: JSON.stringify({ source: 'all', top: 2 }),
                },
              },
            ],
          },
        },
      ],
    });
  });
  vi.stubGlobal('fetch', fetch);
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toMatchObject({
    result: {
      ids: [people[1].id, people[2].id],
      previewAction: true,
      step: { action: 'move' },
    },
    revisions: [1, 2],
  });
  expect(fetch).toHaveBeenCalledOnce();
  expect(read).not.toHaveBeenCalled();
});
