import { randomUUID } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { practiceReviews } from '@project-c/contracts/practice-review';
import { fetchApi } from './server/api';
import {
  getProblem,
  getProblemWithStatement,
  listProblems,
} from './practice-catalog';

vi.mock('./server/api', () => ({ fetchApi: vi.fn() }));

const sample = {
  id: 'musinsa',
  versionId: randomUUID(),
  number: 1,
  source: '기업 공개 과제',
  audience: '개발자용',
  title: 'DB 수강신청 연습',
  client: '무신사',
  job: '백엔드',
  request: '100명이 신청합니다.',
  timeLimitMinutes: 180,
  workspace: true,
  difficulty: null,
  keywords: ['수강신청'],
  sourceUrl: 'https://github.com/musinsatech/2026-musinsa-rookie',
  hasFollowUp: false,
  ratingCount: 0,
  averageRating: null,
  sections: [],
  attachments: [],
};
const member = {
  ...sample,
  id: 'member-' + randomUUID(),
  versionId: randomUUID(),
  number: 2,
  source: '회원 출제',
  title: '배차 검토',
  client: '교통과',
  job: '공용',
  request: '정류장 위치를 정해주세요.',
  sourceUrl: null,
  keywords: ['노선'],
  sections: [{ title: '상황', items: ['시내버스'] }],
  attachments: [{ path: 'data/routes.csv', size: 10, description: '노선' }],
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.mocked(fetchApi).mockReset();
});

test('삭제된 생성 문제는 목록·상세에 나타나지 않고 기존 응시자의 요청만 따로 확인한다', async () => {
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', 'true');
  const removed = { ...member, id: 'rastra-' + randomUUID() };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL) =>
      input.pathname === '/api/practice-problems'
        ? Response.json({
            problems: [],
            migrated: [...practiceReviews.keys(), removed.id],
          })
        : new Response(null, { status: 404 }),
    ),
  );
  expect(await listProblems()).toEqual([]);
  expect(await getProblem(removed.id)).toBeUndefined();
  expect(fetchApi).not.toHaveBeenCalled();
  const resume = () => getProblem(removed.id, false, { forAttempt: true });
  for (const status of [401, 403, 404]) {
    vi.mocked(fetchApi).mockResolvedValueOnce(new Response(null, { status }));
    expect(await resume()).toBeUndefined();
  }
  vi.mocked(fetchApi).mockResolvedValueOnce(Response.json(removed));
  expect((await resume())?.practice?.publication?.versionId).toBe(
    removed.versionId,
  );
  expect(fetchApi).toHaveBeenLastCalledWith(
    '/practice-problems/' + removed.id + '/attempt-copy',
  );
  expect(await getProblem(removed.id)).toBeUndefined();
  expect(fetchApi).toHaveBeenCalledTimes(4);
});

test('부분 이관 중 기존 ID는 중복 없이 대체하고 미이관 풀이와 과거 숫자 링크를 보존한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', 'true');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL) => {
      if (input.pathname === '/api/practice-problems')
        return Response.json({
          problems: [sample, member],
          migrated: ['musinsa', 'toss-scheduling'],
        });
      if (input.pathname.endsWith('/musinsa')) return Response.json(sample);
      if (input.pathname.endsWith(member.id)) return Response.json(member);
      return new Response(null, { status: 404 });
    }),
  );
  const catalog = await listProblems();
  expect(catalog.filter((row) => row.id === 'musinsa')).toMatchObject([
    { title: sample.title },
  ]);
  expect(catalog.some((row) => row.id === 'toss-scheduling')).toBe(false);
  expect(catalog).toHaveLength(11);
  expect(catalog.at(-1)?.id).toBe(member.id);
  expect((await listProblems('교통과 노선')).map((row) => row.id)).toEqual([
    member.id,
  ]);
  expect(
    (await getProblem('game-ops', true))?.materials.length,
  ).toBeGreaterThan(0);
  expect((await getProblem('1003'))?.id).toBe('1003');
  const detail = await getProblem(member.id);
  expect(detail?.materials).toEqual([
    { path: 'data/routes.csv', description: '노선' },
  ]);
  expect(detail?.practice?.publication?.workspace).toBe(true);
});
test('같은 공개판의 허용된 지문만 사용하고 원문 사이트를 새로 호출하지 않는다', async () => {
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', 'true');
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const fetcher = vi.fn(async () =>
    Response.json({ ...sample, statement: '보관한 공개 지문' }),
  );
  vi.stubGlobal('fetch', fetcher);
  const problem = await getProblemWithStatement('musinsa', true);
  expect(problem?.practice?.statement).toBe('보관한 공개 지문');
  expect(problem?.timeLimitMinutes).toBe(180);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test('이관이 끝난 목록과 실습 문제의 실행 조건은 웹의 파일 서버가 없어도 열린다', async () => {
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', 'true');
  vi.stubEnv('PROBLEM_BASE_URL', 'https://legacy.invalid');
  const rules = {
    allowed: ['Java', 'Kotlin', 'Python', 'JavaScript'],
    requiresBuild: true,
    directory: 'src/',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL) => {
      if (input.pathname === '/api/practice-problems')
        return Response.json({
          problems: [sample],
          migrated: [...practiceReviews.keys()],
        });
      if (input.pathname === '/api/practice-problems/musinsa')
        return Response.json({ ...sample, implementation: rules });
      throw new Error('구버전 파일 요청');
    }),
  );
  expect((await listProblems()).map((row) => row.id)).toEqual(['musinsa']);
  expect((await getProblem('musinsa'))?.practice?.implementation).toEqual(
    rules,
  );
});
