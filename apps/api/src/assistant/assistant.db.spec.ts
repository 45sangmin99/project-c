import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type AssistantReply,
  assistantReplySchema,
  greetingReplySchema,
} from '@project-c/contracts';
import { practiceReviews } from '@project-c/contracts/practice-review';
import {
  attemptSnapshots,
  type Database,
  practiceGoals,
  problems,
  problemTags,
  problemTraits,
  tags,
  problemVersions,
  workspaces,
  writtenReviews,
} from '@project-c/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createMember,
  type Member,
  testKeys,
} from '../identity/members.fixture.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../proctoring/separate-tables.fixture.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.
let app: INestApplication;
let tables: SeparateTables;
let db: Database;
let url: string;
let member: Member;
let raonBodies: string[] = [];
let raonReply: () => Response | Promise<Response>;

const FILES = 'https://files.example.test/problems/';
const realFetch = globalThis.fetch;

function manifest(id: string): object {
  return {
    title: `파일 문제 ${id}`,
    client: '파일 회사',
    job: '백엔드',
    request: '만드세요.',
    originalMarkdown: id === 'allra-basket' || id === 'musinsa',
    sourceUrl: 'https://github.com/example/example',
    sections: [{ title: '환경', items: ['Spring Boot'] }],
  };
}

function answer(problemId: string): Response {
  return Response.json({
    choices: [
      {
        message: {
          tool_calls: [
            {
              id: 'call-1',
              type: 'function',
              function: {
                name: 'answer',
                arguments: JSON.stringify({
                  message: '',
                  jobUrls: [],
                  problems: [
                    { id: problemId, fit: 'match', reason: '맞아요.' },
                  ],
                }),
              },
            },
          ],
        },
      },
    ],
  });
}

beforeAll(async () => {
  tables = await createSeparateTables();
  db = tables.db;
  vi.stubEnv('PROBLEM_BASE_URL', FILES);
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const target = String(input);
    if (target.startsWith('https://raon-api.krafton.ai/')) {
      raonBodies.push(String(init?.body));
      return raonReply();
    }
    if (target === `${FILES}index.json`) {
      return Response.json([...practiceReviews.keys()]);
    }
    if (target.startsWith(FILES)) {
      return Response.json(manifest(target.slice(FILES.length).split('/')[0]));
    }
    return realFetch(input, init);
  });
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  url = `${await app.getUrl()}/api/practice-assistant`;
});

afterAll(async () => {
  await app.close();
  await tables.drop();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  member = await createMember(db);
  raonBodies = [];
  raonReply = () => answer('musinsa');
  vi.stubEnv('RAON_API_KEY', 'fake-test-only');
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', 'false');
  vi.stubEnv('WORKSPACES_ENABLED', 'false');
  vi.stubEnv('WORKSPACE_PROBLEMS', '{}');
});

function send(body: unknown, cookie = member.cookie): Promise<Response> {
  return realFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(body),
  });
}
const question = { messages: [{ role: 'user', text: '뭐 풀까?' }] };

async function ask(): Promise<AssistantReply> {
  const response = await send(question);
  expect(response.status).toBe(200);
  return assistantReplySchema.parse(await response.json());
}

test('로그인하지 않았거나 형식이 틀리면 모델을 부르지 않는다', async () => {
  expect((await send(question, '')).status).toBe(401);
  expect((await send({ messages: [] })).status).toBe(400);
  expect(
    (await send({ messages: [{ role: 'assistant', text: '안녕' }] })).status,
  ).toBe(400);
  expect(raonBodies).toEqual([]);
});

test('키가 없으면 503, 모델이 실패하면 502로 답한다', async () => {
  vi.stubEnv('RAON_API_KEY', '');
  expect((await send(question)).status).toBe(503);

  vi.stubEnv('RAON_API_KEY', 'fake-test-only');
  raonReply = () => new Response(null, { status: 500 });
  expect((await send(question)).status).toBe(502);
});

test('본인의 풀이 상태만 붙이고 회원 정보는 모델에 보내지 않는다', async () => {
  const other = await createMember(db);
  await db.insert(attemptSnapshots).values([
    {
      userId: member.id,
      key: 'project-c:submission:musinsa',
      state: 'submitted',
      value: {},
    },
    {
      userId: other.id,
      key: 'project-c:submission:musinsa',
      state: 'completed',
      value: {},
    },
  ]);

  const { problems: cards } = await ask();

  expect(cards).toMatchObject([{ id: 'musinsa', progress: 'submitted' }]);
  expect(raonBodies.join()).not.toContain(member.id);
});

test('가상 환경에서 제출한 문제도 푼 것으로 보고, 그만두거나 미완료로 끝난 응시는 세지 않는다', async () => {
  const attempt = {
    userId: member.id,
    consentVersion: 'test',
    consentAt: new Date(),
    training: false,
    durationSeconds: 60,
    submissionLimit: 1,
    materialsKey: 'test',
    endedAt: new Date(),
  };
  await db.insert(workspaces).values([
    { ...attempt, problemId: 'musinsa', state: 'SUBMITTED' },
    { ...attempt, problemId: 'allra-basket', state: 'ABANDONED' },
  ]);
  expect((await ask()).problems[0].progress).toBe('not-started');

  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  expect((await ask()).problems[0].progress).toBe('submitted');
  raonReply = () => answer('allra-basket');
  expect((await ask()).problems[0].progress).toBe('not-started');

  await db
    .update(workspaces)
    .set({ state: 'INCOMPLETE' })
    .where(eq(workspaces.problemId, 'allra-basket'));
  expect((await ask()).problems[0].progress).toBe('not-started');
});

test('목록에 공개하지 않은 문제를 모델이 고르면 내보내지 않는다', async () => {
  raonReply = () => answer('mimo');

  expect((await send(question)).status).toBe(502);
});

test('DB에 공개한 문제를 함께 추천하고, 목록에서 뺀 문제는 파일로 되살리지 않는다', async () => {
  const add = async (id: string, listed: boolean): Promise<void> => {
    await db.insert(problems).values({ id, source: '기업 공개 과제' });
    const [version] = await db
      .insert(problemVersions)
      .values({
        problemId: id,
        number: 1,
        state: 'PUBLISHED',
        title: `DB 문제 ${id}`,
        client: 'DB 회사',
        job: '데이터 분석',
        audience: '공용',
        request: '분석하세요.',
        durationSeconds: 3600,
        details: { keywords: ['지표'] },
        rights: 'serve',
        rightsBasis: '테스트',
        checkedAt: new Date(),
        publishedAt: new Date(),
      })
      .returning({ id: problemVersions.id });
    await db
      .update(problems)
      .set({ currentVersionId: version.id, listed })
      .where(eq(problems.id, id));
  };
  await add('db-metrics', true);
  await add('musinsa', false);
  await db.insert(problemTraits).values({
    problemId: 'db-metrics',
    job: '시스템 설계',
    deliverable: '문서',
  });
  const [{ id: tagId }] = await db
    .insert(tags)
    .values({ kind: 'topic', name: '지표 분석', aliases: ['대시보드'] })
    .returning({ id: tags.id });
  await db.insert(problemTags).values({ problemId: 'db-metrics', tagId });
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', 'true');

  raonReply = () => answer('db-metrics');
  expect((await ask()).problems).toMatchObject([
    { title: 'DB 문제 db-metrics', timeLimitMinutes: 60 },
  ]);
  // DB에 저장한 태그의 다른 이름으로도 찾는다.
  raonBodies = [];
  raonReply = () =>
    raonBodies.length === 1
      ? choose('search_problems', { words: ['대시보드'] })
      : answer('db-metrics');
  await send({
    messages: [{ role: 'user', text: '맞는 문제' }],
    posting: '대시보드를 만듭니다.',
  });
  expect(raonBodies[1]).toContain('지표 분석');
  expect(raonBodies[1]).toContain('\\\"problemIds\\\":[\\\"db-metrics\\\"]');

  raonReply = () => answer('musinsa');
  expect((await send(question)).status).toBe(502);
});

test('같은 회원은 한 번에 하나씩, 1분에 열 번까지 물을 수 있다', async () => {
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  raonReply = async () => {
    await held;
    return answer('musinsa');
  };
  const first = send(question);
  await vi.waitFor(() => expect(raonBodies).toHaveLength(1));
  expect((await send(question)).status).toBe(429);
  release();
  expect((await first).status).toBe(200);

  raonReply = () => answer('musinsa');
  for (let count = 2; count <= 10; count++) {
    expect((await send(question)).status).toBe(200);
  }
  expect((await send(question)).status).toBe(429);
  expect((await send(question, (await createMember(db)).cookie)).status).toBe(
    200,
  );
});

function choose(name: string, input: unknown): Response {
  return Response.json({
    choices: [
      {
        message: {
          tool_calls: [
            {
              id: 'call-1',
              type: 'function',
              function: { name, arguments: JSON.stringify(input) },
            },
          ],
        },
      },
    ],
  });
}

async function submitPractice(
  userId: string,
  day: number,
  score: number,
  summary = '요약',
): Promise<void> {
  const at = new Date(Date.UTC(2026, 11, day));
  const [{ id }] = await db
    .insert(workspaces)
    .values({
      userId,
      problemId: 'musinsa',
      state: 'SUBMITTED',
      createdAt: at,
      endedAt: at,
      consentVersion: 'test',
      consentAt: at,
      training: false,
      durationSeconds: 60,
      submissionLimit: 1,
      materialsKey: 'test',
    })
    .returning({ id: workspaces.id });
  await db.insert(writtenReviews).values({
    attemptId: id,
    answer: '비공개 답안',
    file: 'main.ts',
    report: {
      scores: { 기술: score, 의도: score, 인지: 13 },
      feedback: { 기술: '가', 의도: '나', 인지: '다' },
      summary,
      next: '다음',
    },
  });
}

test('홈의 학습 기록은 본인 제출만 최신순으로 반환하고 반복 제출과 점수를 보존한다', async () => {
  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  const other = await createMember(db);
  await submitPractice(member.id, 20, 41);
  await submitPractice(other.id, 21, 51);
  await submitPractice(member.id, 22, 72);
  expect((await realFetch(`${url}/activity`)).status).toBe(401);
  const response = await realFetch(`${url}/activity`, {
    headers: { cookie: member.cookie },
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([
    {
      problemId: 'musinsa',
      submitted: '2026-12-22',
      scores: { 기술: 72, 의도: 72, 인지: 13 },
    },
    {
      problemId: 'musinsa',
      submitted: '2026-12-20',
      scores: { 기술: 41, 의도: 41, 인지: 13 },
    },
  ]);
  expect(raonBodies).toEqual([]);
});

test('결과만 물으면 본인이 마지막으로 제출한 평가를 보여 주고 모델에 보내지 않는다', async () => {
  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  const other = await createMember(db);
  await submitPractice(member.id, 20, 41);
  await submitPractice(member.id, 21, 67);
  await submitPractice(other.id, 22, 99);

  raonReply = () => choose('show_results', { problemId: null });
  expect((await ask()).results).toMatchObject([
    {
      problemId: 'musinsa',
      submittedAt: '2026-12-21T00:00:00.000Z',
      grade: {
        scores: { 기술: 67, 인지: 13 },
        focus: { axis: '인지', action: '다' },
      },
    },
  ]);
  expect(raonBodies.join()).not.toMatch(/비공개 답안|요약|67/);
});

test('등록된 문제만 시작을 묻고, 묻는 것만으로 연습을 만들지 않는다', async () => {
  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  vi.stubEnv(
    'WORKSPACE_PROBLEMS',
    '{"musinsa":{"durationSeconds":10800,"materialsKey":"practice-materials/a.json"}}',
  );
  raonReply = () => choose('start_practice', { problemId: 'musinsa' });
  expect((await ask()).start).toMatchObject({
    timeLimitMinutes: 180,
    href: '/problems/musinsa/solve',
  });
  raonReply = () => choose('start_practice', { problemId: 'allra-basket' });
  expect((await ask()).start).toBeNull();
  expect(
    await db.select().from(workspaces).where(eq(workspaces.userId, member.id)),
  ).toEqual([]);
});

test('코치는 새 평가가 나올 때만 목표를 확인하고, 이루면 다음 목표로 넘어간다', async () => {
  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  const coach = async (cookie = member.cookie): Promise<unknown> => {
    const response = await realFetch(`${url}/coach`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(response.status).toBe(200);
    return response.json();
  };
  const model = (goal: string, isAchieved: boolean) => (): Response =>
    raonBodies.at(-1)?.includes('review_goal')
      ? choose('review_goal', { action: '설명하기', isAchieved })
      : choose('set_goal', {
          goal,
          problemId: 'allra-basket',
        });
  expect((await realFetch(`${url}/coach`, { method: 'POST' })).status).toBe(
    401,
  );
  expect(await coach()).toEqual({ coach: null });
  expect(raonBodies).toEqual([]);

  await submitPractice(member.id, 20, 70);
  raonReply = model('실패 상황 하나 설명하기', false);
  // 요청이 겹쳐도 목표는 하나만 만든다.
  await Promise.all([coach(), coach()]);
  expect(await coach()).toMatchObject({
    coach: {
      goal: '실패 상황 하나 설명하기',
      axis: '인지',
      last: null,
      achievedCount: 0,
    },
  });
  expect(raonBodies).toHaveLength(1);
  expect(raonBodies.join()).not.toMatch(/비공개 답안/);
  expect(raonBodies.join()).not.toContain(member.id);

  // 이루지 못하면 목표를 그대로 둔다.
  await submitPractice(member.id, 21, 70, '실패 상황은 아직 빠져 있어요.');
  raonReply = model('다른 목표를 하나 정하기', false);
  expect(await coach()).toMatchObject({
    coach: {
      goal: '실패 상황 하나 설명하기',
      last: { outcome: 'kept', from: 13, to: 13, isSameProblem: true },
    },
  });

  await submitPractice(member.id, 22, 70, '실패 상황을 순서대로 설명했어요.');
  raonReply = model('경계값 하나를 골라 확인하기', true);
  expect(await coach()).toMatchObject({
    coach: {
      goal: '경계값 하나를 골라 확인하기',
      last: {
        goal: '실패 상황 하나 설명하기',
        outcome: 'achieved',
        evidence: '실패 상황을 순서대로 설명했어요.',
      },
      achievedCount: 1,
    },
  });
  expect(
    await db
      .select()
      .from(practiceGoals)
      .where(eq(practiceGoals.userId, member.id)),
  ).toHaveLength(2);

  // 두 번 확인해도 해내지 못하면 목표를 바꾼다.
  await submitPractice(member.id, 23, 70, '경계값은 다루지 않았어요.');
  raonReply = model('쓰지 않는 목표를 하나 정하기', false);
  expect(await coach()).toMatchObject({ coach: { last: { outcome: 'kept' } } });
  await submitPractice(member.id, 24, 70, '경계값은 이번에도 빠졌어요.');
  raonReply = model('작은 목표를 새로 정하기', false);
  expect(await coach()).toMatchObject({
    coach: {
      goal: '작은 목표를 새로 정하기',
      last: { goal: '경계값 하나를 골라 확인하기', outcome: 'changed' },
      achievedCount: 1,
    },
  });

  // 다른 회원에게는 보이지 않는다.
  expect(await coach((await createMember(db)).cookie)).toEqual({ coach: null });
});

test('코치의 모델이 실패하면 마지막 평가의 조언을 보여 주고 저장하지 않는다', async () => {
  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  await submitPractice(member.id, 20, 70);
  raonReply = () => new Response(null, { status: 500 });
  for (let time = 0; time < 2; time++) {
    const response = await realFetch(`${url}/coach`, {
      method: 'POST',
      headers: { cookie: member.cookie },
    });
    expect(await response.json()).toMatchObject({
      coach: { goal: '다', axis: '인지', last: null },
    });
  }
  // 실패한 뒤 바로 다시 부르지 않는다.
  expect(raonBodies).toHaveLength(1);
  expect(
    await db
      .select()
      .from(practiceGoals)
      .where(eq(practiceGoals.userId, member.id)),
  ).toEqual([]);
});

test('먼저 건네는 말은 모델 없이 본인의 기록과 목표로 정한다', async () => {
  const greet = (body: object, cookie = member.cookie): Promise<Response> =>
    realFetch(`${url}/greeting`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie,
      },
      body: JSON.stringify(body),
    });
  const goal = { role: '백엔드' };
  vi.stubEnv('RAON_API_KEY', '');

  expect((await greet({ goal: null, excluded: [] }, '')).status).toBe(401);
  expect((await greet({ goal: {} })).status).toBe(400);

  const first = greetingReplySchema.parse(
    await (await greet({ goal, excluded: [] })).json(),
  );
  expect(first.kind).toBe('goal');
  const next = greetingReplySchema.parse(
    await (await greet({ goal, excluded: [first.problem?.id] })).json(),
  );
  expect(next.problem?.id).not.toBe(first.problem?.id);
  expect(raonBodies).toEqual([]);
});
