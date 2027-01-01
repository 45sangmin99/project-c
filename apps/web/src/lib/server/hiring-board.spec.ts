import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadHiringBoard } from './hiring-board';
import { currentUser } from './identity';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (key: string) => (key === 'access' ? { value: 'token' } : undefined),
  }),
}));
vi.mock('./identity', () => ({ currentUser: vi.fn() }));
vi.mock('./identity-config', () => ({
  getIdentityConfig: () => ({ accessCookie: 'access' }),
}));
vi.mock('./exams', () => ({ findCompany: vi.fn() }));

const org = crypto.randomUUID();
const user = { id: crypto.randomUUID(), name: '담당자' };
const job = {
  id: crypto.randomUUID(),
  ownerId: user.id,
  revision: 0,
  createdAt: new Date().toISOString(),
  title: '채용',
  description: '',
  closed: false,
  examId: null,
  planId: null,
};
const person = {
  id: crypto.randomUUID(),
  name: '테스트',
  email: '',
  jobId: job.id,
  stage: '서류',
  screeningScore: 87,
  revision: 0,
  inviteId: null,
};
const other = {
  ...person,
  id: crypto.randomUUID(),
  jobId: crypto.randomUUID(),
};
const round = {
  id: crypto.randomUUID(),
  jobId: job.id,
  title: '평가',
  definition: null,
};
const data = {
  members: [user],
  jobs: [job],
  trialExamId: null,
  trials: [],
  events: [],
  exams: [],
  invites: [],
  people: [person, other],
  rounds: [round],
  entries: [
    {
      personId: other.id,
      roundId: round.id,
      start: job.createdAt,
      end: job.createdAt,
      state: '미응시',
      reminded: false,
      report: null,
    },
  ],
};
const prefix =
  '/api/company/recruiting/' + org + '/jobs/' + job.id + '/applicants/';
const api = vi.fn(async (_path: string, _init: RequestInit) =>
  Response.json(data),
);
function load() {
  return loadHiringBoard(org, job.id, new AbortController().signal);
}

beforeEach(() => {
  vi.mocked(currentUser).mockResolvedValue(user);
  vi.stubGlobal('fetch', api);
  vi.stubEnv('API_ORIGIN', 'http://api.local');
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('비로그인, 조직 접근 거부, 다른 공고를 거부한다', async () => {
  vi.mocked(currentUser).mockResolvedValueOnce(null);
  expect(await load()).toBeNull();
  expect(api).not.toHaveBeenCalled();
  api.mockResolvedValueOnce(new Response(null, { status: 403 }));
  expect(await load()).toBeNull();
  expect(
    await loadHiringBoard(org, other.jobId, new AbortController().signal),
  ).toBeNull();
  api.mockResolvedValueOnce(Response.json({ ...data, members: [] }));
  expect(await load()).toBeNull();
});

it('현재 공고의 지원자와 응시 기록만 연결하고 공고가 열려 있는 기업 구성원에게 작업을 허용한다', async () => {
  const board = await load();
  expect(board?.manage).toBe(true);
  expect(board?.ctx.people).toEqual([person]);
  expect(board?.ctx.entries.size).toBe(0);
  expect(board?.ctx.state(person)).toBe('서류 점수 87점');
  expect(board?.ctx.state({ ...person, stage: 'AI 평가' })).toBe('초대 전');
  api.mockResolvedValueOnce(
    Response.json({ ...data, jobs: [{ ...job, closed: true }] }),
  );
  expect((await load())?.manage).toBe(false);
  api.mockResolvedValueOnce(
    Response.json({
      ...data,
      jobs: [{ ...job, ownerId: crypto.randomUUID() }],
    }),
  );
  expect((await load())?.manage).toBe(true);
  api.mockResolvedValueOnce(
    Response.json({
      ...data,
      jobs: [{ ...job, ownerId: null }],
      entries: [{ ...data.entries[0], personId: person.id }],
    }),
  );
  const sole = await load();
  expect(sole?.manage).toBe(true);
  expect(sole?.ctx.entries.get(person.id)?.examName).toBe('평가');
  expect(sole?.ctx.state({ ...person, stage: 'AI 평가' })).toBe('미응시');
});

it('허용한 지원서 원문과 검색 경로에만 현재 로그인 쿠키를 전달한다', async () => {
  const board = await load();
  if (!board) throw Error('공고 없음');
  const { read } = board;
  for (const path of [
    prefix + other.id,
    'https://other.local' + prefix + person.id,
    prefix + '../imports',
    prefix + 'search',
  ]) {
    expect((await read(path)).status).toBe(403);
  }
  expect((await read(prefix + person.id, { method: 'DELETE' })).status).toBe(
    403,
  );
  await expect(
    read(prefix + 'search', { method: 'POST', body: '{}' }),
  ).rejects.toThrow();
  expect(api).toHaveBeenCalledTimes(1);
  await read(prefix + person.id, { headers: { Authorization: 'untrusted' } });
  const [path, init] = api.mock.calls[1];
  expect(path).toBe('http://api.local' + prefix + person.id);
  expect(init.redirect).toBe('error');
  const headers = new Headers(init.headers);
  expect(headers.get('cookie')).toBe('access=token');
  expect(headers.has('authorization')).toBe(false);
  const body = JSON.stringify({ filter: { terms: [['개선']] } });
  await read(prefix + 'search', { method: 'POST', body });
  const search = api.mock.calls[2][1];
  expect(search).toMatchObject({ method: 'POST', body });
  expect(new Headers(search.headers).get('X-Sphinx-Request')).toBe('hiring');
});
