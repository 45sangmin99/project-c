import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  adminMembersSchema,
  adminOrganizationsSchema,
  adminOverviewSchema,
  adminProblemSchema,
  adminProblemsSchema,
  authoredProblemSchema,
  authoredProblemsSchema,
  createdSchema,
  type ProblemContentRecord,
} from '@project-c/contracts';
import { adminLogs, type Database, identityUsers } from '@project-c/database';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createMember,
  type Member,
  testKeys,
} from '../identity/members.fixture.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

let app: INestApplication;
let baseUrl: string;
let db: Database;
let admin: Member;
let member: Member;
let other: Member;

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api`;
  db = app.get<Database>(DATABASE);
  [admin, member, other] = await Promise.all([
    createMember(db),
    createMember(db),
    createMember(db),
  ]);
  await setRole(admin, 'admin');
});

afterAll(async () => {
  await app.close();
});

function setRole({ id }: Member, role: 'user' | 'admin') {
  return db.update(identityUsers).set({ role }).where(eq(identityUsers.id, id));
}

function send(
  method: string,
  path: string,
  user?: Member,
  body?: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { cookie: user?.cookie ?? '', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const getStatus = async (...args: Parameters<typeof send>) =>
  (await send(...args)).status;

const read = async (path: string, user: Member): Promise<unknown> =>
  (await send('GET', path, user)).json();

const findLogs = (targetId: string) =>
  db
    .select({
      adminId: adminLogs.adminId,
      action: adminLogs.action,
      userId: adminLogs.userId,
    })
    .from(adminLogs)
    .where(eq(adminLogs.targetId, targetId))
    .orderBy(asc(adminLogs.id));

async function createOrganization(): Promise<string> {
  const response = await send('POST', '/admin/organizations', admin, {
    name: ` 기업 ${randomUUID()} `,
    contact: 'hr@example.com',
  });
  expect(response.status).toBe(201);
  return createdSchema.parse(await response.json()).id;
}

const CONTENT: ProblemContentRecord = {
  title: '점심 식수 맞추기',
  client: '영양사',
  scene: '날마다 점심을 준비합니다.',
  request: '몇 인분을 준비할지 알려 주세요.',
  timeLimitMinutes: 90,
  difficulty: '보통',
  conditions: [{ id: 3, topic: '휴일', answer: '연휴에는 적게 와요.' }],
  starterFiles: [],
  hiddenFiles: [
    { kind: 'data', path: 'hidden/a.csv', description: '' },
    { kind: 'correct', path: 'examples/correct/a.js', description: '' },
    { kind: 'wrong', path: 'examples/wrong/a.js', description: '' },
  ],
};

async function createProblem(
  author: Member,
  content: ProblemContentRecord = CONTENT,
): Promise<string> {
  const response = await send('POST', '/authored-problems', author, content);
  expect(response.status).toBe(201);
  return createdSchema.parse(await response.json()).id;
}

const findOwn = async (id: string, author: Member) =>
  authoredProblemSchema.parse(await read(`/authored-problems/${id}`, author));

const findForReview = async (id: string) =>
  adminProblemSchema.parse(await read(`/admin/problems/${id}`, admin));

test('모든 운영 API는 관리자에게만 있고, 관리자에서 빼면 바로 막힌다', async () => {
  const id = randomUUID();
  const organization = { name: '이름', contact: '연락처' };
  const requestedAt = new Date().toISOString();
  const calls: readonly (readonly [string, string, unknown?])[] = [
    ['GET', '/admin/overview'],
    ['GET', '/admin/members'],
    ['GET', '/admin/organizations'],
    ['POST', '/admin/organizations', organization],
    ['PUT', `/admin/organizations/${id}`, organization],
    ['PUT', `/admin/organizations/${id}/reviewers/${id}`],
    ['DELETE', `/admin/organizations/${id}/reviewers/${id}`],
    ['GET', '/admin/problems'],
    ['GET', `/admin/problems/${id}`],
    ['POST', `/admin/problems/${id}/approve`, { requestedAt }],
    [
      'POST',
      `/admin/problems/${id}/return`,
      { requestedAt, notes: [{ place: 'title', ask: '고쳐 주세요' }] },
    ],
  ];
  for (const [method, path, body] of calls) {
    expect(await getStatus(method, path, undefined, body), path).toBe(401);
    expect(await getStatus(method, path, member, body), path).toBe(404);
  }

  const former = await createMember(db);
  await setRole(former, 'admin');
  expect(await getStatus('GET', '/admin/overview', former)).toBe(200);
  await setRole(former, 'user');
  expect(await getStatus('GET', '/admin/overview', former)).toBe(404);
});

test('기업을 등록하고 고치고, 담당자를 넣고 빼며, 바뀐 것만 기록한다', async () => {
  const organizationId = await createOrganization();
  const path = `/admin/organizations/${organizationId}`;
  const reviewerPath = `${path}/reviewers/${member.id}`;
  expect(
    await getStatus('PUT', path, admin, {
      name: '새 이름',
      contact: '새 번호',
    }),
  ).toBe(204);
  expect(
    await getStatus('PUT', path, admin, { name: ' ', contact: '번호' }),
  ).toBe(400);

  expect((await read('/company/exams', member)) as object).toMatchObject({
    organizations: [],
  });
  expect(await getStatus('PUT', reviewerPath, admin)).toBe(204);
  expect(await getStatus('PUT', reviewerPath, admin)).toBe(204);
  expect((await read('/company/exams', member)) as object).toMatchObject({
    organizations: [{ id: organizationId, name: '새 이름' }],
  });
  const { organizations } = adminOrganizationsSchema.parse(
    await read('/admin/organizations', admin),
  );
  expect(organizations.find(({ id }) => id === organizationId)).toEqual({
    id: organizationId,
    name: '새 이름',
    contact: '새 번호',
    examCount: 0,
    reviewers: [{ id: member.id, name: '테스터', provider: 'github' }],
  });

  expect(await getStatus('DELETE', reviewerPath, admin)).toBe(204);
  expect(await getStatus('DELETE', reviewerPath, admin)).toBe(204);
  expect((await read('/company/exams', member)) as object).toMatchObject({
    organizations: [],
  });
  const log = { adminId: admin.id, userId: null };
  expect(await findLogs(organizationId)).toEqual([
    { ...log, action: 'organization-created' },
    { ...log, action: 'organization-updated' },
    { ...log, action: 'reviewer-added', userId: member.id },
    { ...log, action: 'reviewer-removed', userId: member.id },
  ]);
});

test('없는 기업이나 회원은 404로 답하고 기록하지 않는다', async () => {
  const organizationId = await createOrganization();
  const missing = randomUUID();
  const organization = { name: '이름', contact: '연락처' };
  for (const [path, body] of [
    [`/admin/organizations/${missing}`, organization],
    [`/admin/organizations/${missing}/reviewers/${member.id}`, undefined],
    [`/admin/organizations/${organizationId}/reviewers/${missing}`, undefined],
  ] as const) {
    expect(await getStatus('PUT', path, admin, body), path).toBe(404);
  }
  expect(await findLogs(missing)).toEqual([]);
  expect(await findLogs(organizationId)).toHaveLength(1);
});

test('회원을 최근 가입순으로 보여 주고, 이름의 %와 _는 글자로 찾는다', async () => {
  const mark = randomUUID();
  const [first, second] = [await createMember(db), await createMember(db)];
  const rename = ({ id }: Member, name: string, createdAt: Date | null) =>
    db
      .update(identityUsers)
      .set({ name, createdAt })
      .where(eq(identityUsers.id, id));
  await rename(first, `${mark} 100%`, null);
  await rename(second, `${mark} 1000`, new Date('2026-12-01T00:00:00Z'));

  const find = async (name: string) =>
    adminMembersSchema.parse(
      await read(`/admin/members?${new URLSearchParams({ q: name })}`, admin),
    ).members;
  expect(await find(mark)).toEqual([
    {
      id: second.id,
      name: `${mark} 1000`,
      provider: 'github',
      isAdmin: false,
      joinedAt: '2026-12-01T00:00:00.000Z',
      organizations: [],
    },
    expect.objectContaining({ id: first.id, joinedAt: null }),
  ]);
  expect((await find(`${mark} 100%`)).map(({ id }) => id)).toEqual([first.id]);
});

test('현황에는 수만 있고 지원자를 알 수 있는 값은 없다', async () => {
  const overview = await read('/admin/overview', admin);
  // 형식에 없는 값이 하나라도 있으면 실패한다.
  expect(adminOverviewSchema.strict().parse(overview)).toEqual(overview);
  expect(adminOverviewSchema.parse(overview).memberCount).toBeGreaterThan(0);
});

test('문제를 신청하고, 돌려받아 고치고, 다시 신청해 승인받는다', async () => {
  const id = await createProblem(member);
  const path = `/authored-problems/${id}`;
  expect(await findOwn(id, member)).toMatchObject({ state: 'draft' });
  // 작성 중인 문제는 관리자에게도 보이지 않는다.
  expect(await getStatus('GET', `/admin/problems/${id}`, admin)).toBe(404);

  expect(await getStatus('POST', `${path}/request`, member, CONTENT)).toBe(204);
  expect(await getStatus('PUT', path, member, CONTENT)).toBe(409);
  expect(await getStatus('DELETE', path, member)).toBe(409);
  const { requestedAt } = await findForReview(id);
  const { waiting } = adminProblemsSchema.parse(
    await read('/admin/problems', admin),
  );
  expect(waiting.map((problem) => problem.id)).toContain(id);

  const giveBack = (place: string) =>
    getStatus('POST', `/admin/problems/${id}/return`, admin, {
      requestedAt,
      notes: [{ place, ask: '더 자세히 적어 주세요.' }],
    });
  expect(await giveBack('condition-1')).toBe(400);
  expect(await giveBack('condition-3')).toBe(204);
  expect(await giveBack('condition-3')).toBe(409);
  expect(await findOwn(id, member)).toMatchObject({
    state: 'returned',
    hasEdits: false,
    notes: [
      {
        place: 'condition-3',
        label: '조건 1',
        text: '휴일: 연휴에는 적게 와요.',
        ask: '더 자세히 적어 주세요.',
      },
    ],
  });

  const edited = { ...CONTENT, title: '고친 이름' };
  expect(await getStatus('PUT', path, member, edited)).toBe(204);
  expect(await findOwn(id, member)).toMatchObject({ hasEdits: true });
  expect(await getStatus('POST', `${path}/request`, member, edited)).toBe(204);

  // 예전 신청을 보고 누른 승인은 새 신청에 쓰지 않는다.
  const approve = (seenAt: string) =>
    getStatus('POST', `/admin/problems/${id}/approve`, admin, {
      requestedAt: seenAt,
    });
  expect(await approve(requestedAt)).toBe(409);
  const latest = await findForReview(id);
  expect(latest).toMatchObject({ title: '고친 이름', decidedAt: null });
  expect(await approve(latest.requestedAt)).toBe(204);
  expect(await findOwn(id, member)).toMatchObject({ state: 'approved' });
  expect(await getStatus('PUT', path, member, CONTENT)).toBe(409);
  expect(await getStatus('DELETE', path, member)).toBe(409);
  expect((await findLogs(id)).map(({ action }) => action)).toEqual([
    'problem-returned',
    'problem-approved',
  ]);
});

test('두 관리자가 동시에 처리하면 하나만 받아들인다', async () => {
  const id = await createProblem(member);
  await send('POST', `/authored-problems/${id}/request`, member, CONTENT);
  const { requestedAt } = await findForReview(id);
  const statuses = await Promise.all([
    getStatus('POST', `/admin/problems/${id}/approve`, admin, { requestedAt }),
    getStatus('POST', `/admin/problems/${id}/return`, admin, {
      requestedAt,
      notes: [{ place: 'title', ask: '고쳐 주세요.' }],
    }),
  ]);
  expect(statuses.toSorted()).toEqual([204, 409]);
  expect(await findLogs(id)).toHaveLength(1);
});

test('다른 회원의 문제는 보거나 바꿀 수 없다', async () => {
  const id = await createProblem(member);
  const path = `/authored-problems/${id}`;
  expect(await getStatus('GET', path)).toBe(401);
  for (const [method, target, body] of [
    ['GET', path, undefined],
    ['PUT', path, CONTENT],
    ['POST', `${path}/request`, CONTENT],
    ['DELETE', path, undefined],
  ] as const) {
    // 관리자라도 운영 API가 아니면 남의 문제를 다룰 수 없다.
    expect(await getStatus(method, target, other, body), method).toBe(404);
    expect(await getStatus(method, target, admin, body), method).toBe(404);
  }
  const list = authoredProblemsSchema.parse(
    await read('/authored-problems', other),
  );
  expect(list.problems).toEqual([]);
  expect(await getStatus('DELETE', path, member)).toBe(204);
  expect(await getStatus('GET', path, member)).toBe(404);
});

test('덜 적은 문제는 저장할 수 있지만 신청할 수 없다', async () => {
  const incomplete = { ...CONTENT, title: ' ', timeLimitMinutes: null };
  const id = await createProblem(member, incomplete);
  const request = (content: unknown) =>
    getStatus('POST', `/authored-problems/${id}/request`, member, content);
  expect(await request(incomplete)).toBe(400);
  expect(
    await request({
      ...CONTENT,
      conditions: [{ id: 1, topic: '휴일, 규칙', answer: '답' }],
    }),
  ).toBe(400);
  expect(await request({ ...CONTENT, timeLimitMinutes: 61 })).toBe(400);
  expect(await findOwn(id, member)).toMatchObject({ state: 'draft' });
});
