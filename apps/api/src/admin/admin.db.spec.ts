import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  adminMemberDetailSchema,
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
import {
  adminLogs,
  TEST_ADMIN_ID,
  type Database,
  examInvites,
  identityUsers,
} from '@project-c/database';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createInvite,
  createMember,
  type Member,
  testKeys,
  signToken,
  toAccessCookie,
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

async function createOrganization(
  reviewerIds: readonly string[] = [],
): Promise<string> {
  const response = await send('POST', '/admin/organizations', admin, {
    name: ` 기업 ${randomUUID()} `,
    contact: 'hr@example.com',
    reviewerIds,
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
  const organization = { name: '이름', contact: '02-1234-5678' };
  const requestedAt = new Date().toISOString();
  const calls: readonly (readonly [string, string, unknown?])[] = [
    ['GET', '/admin/overview'],
    ['GET', '/admin/members'],
    ['GET', `/admin/members/${id}`],
    ['PUT', `/admin/members/${id}/suspension`, { reason: '이유' }],
    ['DELETE', `/admin/members/${id}/suspension`],
    ['GET', '/admin/organizations'],
    ['POST', '/admin/organizations', { ...organization, reviewerIds: [] }],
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
      contact: '채용팀 010-1234-5678',
    }),
  ).toBe(204);
  expect(
    await getStatus('PUT', path, admin, { name: ' ', contact: 'a@b.co' }),
  ).toBe(400);
  expect(
    await getStatus('PUT', path, admin, {
      name: '이름',
      contact: '문의 주세요',
    }),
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
    contact: '채용팀 010-1234-5678',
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

test('기업을 등록하면서 담당자를 함께 넣고, 없는 회원이 있으면 아무것도 만들지 않는다', async () => {
  const [first, second] = [await createMember(db), await createMember(db)];
  const organizationId = await createOrganization([first.id, second.id]);
  for (const reviewer of [first, second]) {
    expect((await read('/company/exams', reviewer)) as object).toMatchObject({
      organizations: [{ id: organizationId }],
    });
  }
  expect((await findLogs(organizationId)).map(({ action }) => action)).toEqual([
    'organization-created',
    'reviewer-added',
    'reviewer-added',
  ]);

  const name = `실패 ${randomUUID()}`;
  const create = (reviewerIds: readonly string[]) =>
    getStatus('POST', '/admin/organizations', admin, {
      name,
      contact: 'hr@example.com',
      reviewerIds,
    });
  expect(await create([first.id, randomUUID()])).toBe(400);
  expect(await create([first.id, first.id])).toBe(400);
  const { organizations } = adminOrganizationsSchema.parse(
    await read('/admin/organizations', admin),
  );
  expect(organizations.map((organization) => organization.name)).not.toContain(
    name,
  );
});

test('없는 기업이나 회원은 404로 답하고 기록하지 않는다', async () => {
  const organizationId = await createOrganization();
  const missing = randomUUID();
  const organization = { name: '이름', contact: '02-1234-5678' };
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
      isSuspended: false,
      organizations: [],
    },
    expect.objectContaining({ id: first.id, joinedAt: null }),
  ]);
  expect((await find(`${mark} 100%`)).map(({ id }) => id)).toEqual([first.id]);
});

test('회원을 구분, 로그인 방식, 기업으로 거르고 조건을 함께 쓴다', async () => {
  const mark = randomUUID();
  const organizationId = await createOrganization();
  const [manager, reviewer, both, plain] = await Promise.all(
    Array.from({ length: 4 }, () => createMember(db)),
  );
  for (const { id } of [manager, reviewer, both, plain]) {
    await db
      .update(identityUsers)
      .set({ name: mark })
      .where(eq(identityUsers.id, id));
  }
  await setRole(manager, 'admin');
  await setRole(both, 'admin');
  await db
    .update(identityUsers)
    .set({ provider: 'google' })
    .where(eq(identityUsers.id, plain.id));
  for (const { id } of [reviewer, both]) {
    const path = `/admin/organizations/${organizationId}/reviewers/${id}`;
    expect(await getStatus('PUT', path, admin)).toBe(204);
  }

  const find = async (filter: Record<string, string>) => {
    const query = new URLSearchParams({ q: mark, ...filter });
    const found = await read(`/admin/members?${query}`, admin);
    return adminMembersSchema
      .parse(found)
      .members.map(({ id }) => id)
      .toSorted();
  };
  const ids = (...members: readonly Member[]) =>
    members.map(({ id }) => id).toSorted();
  expect(await find({})).toEqual(ids(manager, reviewer, both, plain));
  expect(await find({ kind: 'admin' })).toEqual(ids(manager, both));
  expect(await find({ kind: 'reviewer' })).toEqual(ids(reviewer, both));
  expect(await find({ kind: 'member' })).toEqual(ids(plain));
  expect(await find({ provider: 'google' })).toEqual(ids(plain));
  expect(await find({ organizationId })).toEqual(ids(reviewer, both));
  expect(await find({ organizationId, kind: 'admin' })).toEqual(ids(both));
  expect(await find({ organizationId: randomUUID() })).toEqual([]);
  expect(await getStatus('GET', '/admin/members?kind=owner', admin)).toBe(400);
});

const findMember = async (id: string) =>
  adminMemberDetailSchema.parse(await read(`/admin/members/${id}`, admin));

test('회원 상세에 신청한 문제만 나오고, 작성 중인 문제는 수만 나온다', async () => {
  const author = await createMember(db);
  await createProblem(author, { ...CONTENT, title: '작성 중인 제목' });
  const id = await createProblem(author);
  await send('POST', `/authored-problems/${id}/request`, author, CONTENT);
  await createInvite(db, author);

  const detail = await read(`/admin/members/${author.id}`, admin);
  // 응시한 시험처럼 형식에 없는 값이 하나라도 있으면 실패한다.
  expect(adminMemberDetailSchema.strict().parse(detail)).toMatchObject({
    id: author.id,
    suspension: null,
    draftCount: 1,
    problems: [{ id, title: CONTENT.title, state: 'waiting' }],
  });
  expect(JSON.stringify(detail)).not.toMatch(/작성 중인 제목|테스트 시험/);
  expect(await getStatus('GET', `/admin/members/${randomUUID()}`, admin)).toBe(
    404,
  );
});

test('이유를 적어 정지하고 풀며, 관리자와 이미 정지한 회원은 거절한다', async () => {
  const target = await createMember(db);
  const path = `/admin/members/${target.id}/suspension`;
  const suspend = (reason: string, to = path) =>
    getStatus('PUT', to, admin, { reason });
  expect(await suspend(' ')).toBe(400);
  expect(await suspend('도배')).toBe(204);
  expect(await suspend('도배')).toBe(409);
  expect(await suspend('실수', `/admin/members/${admin.id}/suspension`)).toBe(
    409,
  );
  const { suspension } = await findMember(target.id);
  expect(suspension).toMatchObject({ reason: '도배' });
  expect(suspension?.effectiveAt).toBe(suspension?.suspendedAt);

  const findIds = async (status: string) =>
    adminMembersSchema
      .parse(await read(`/admin/members?status=${status}`, admin))
      .members.map(({ id }) => id);
  expect(await findIds('suspended')).toContain(target.id);
  expect(await findIds('active')).not.toContain(target.id);

  expect(await getStatus('DELETE', path, admin)).toBe(204);
  expect(await getStatus('DELETE', path, admin)).toBe(204);
  expect((await findMember(target.id)).suspension).toBeNull();
  expect((await findLogs(target.id)).map(({ action }) => action)).toEqual([
    'member-suspended',
    'member-restored',
  ]);
});

test('응시 중이면 시험이 끝날 때부터 정지하고, 오래 두고 끝내지 않은 시험은 기다리지 않는다', async () => {
  const suspendAfter = async (startedMinutesAgo: number) => {
    const target = await createMember(db);
    const token = await createInvite(db, target, { timeLimitMinutes: 90 });
    await db
      .update(examInvites)
      .set({
        state: 'in-progress',
        startedAt: sql`now() - make_interval(mins => ${startedMinutesAgo}::int)`,
      })
      .where(eq(examInvites.token, token));
    await send('PUT', `/admin/members/${target.id}/suspension`, admin, {
      reason: '이유',
    });
    const { suspension } = await findMember(target.id);
    const { effectiveAt = '', suspendedAt = '' } = suspension ?? {};
    return Math.round(
      (Date.parse(effectiveAt) - Date.parse(suspendedAt)) / 6e4,
    );
  };
  // 풀이 90분과 여유 30분 가운데 20분이 지났다.
  expect(await suspendAfter(20)).toBe(100);
  expect(await suspendAfter(60 * 24)).toBe(0);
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

test('개발 설정이 없는 서버에서는 테스트 계정에도 관리자 권한을 주지 않는다', async () => {
  const tester = {
    id: TEST_ADMIN_ID,
    cookie: toAccessCookie(await signToken({ sub: TEST_ADMIN_ID })),
  };
  vi.stubEnv('WORKSPACE_WEB_ORIGIN', 'https://example.invalid');
  try {
    expect(await getStatus('GET', '/admin/overview', tester)).toBe(404);
    expect(await getStatus('GET', '/admin/generation', tester)).toBe(404);
  } finally {
    vi.unstubAllEnvs();
  }
});

// packages/database/scripts/dev-test-admin.sql을 적용한 로컬 테스트 DB에서만 실행한다.
test.runIf(process.env.TEST_ADMIN_FIXTURE === 'true')(
  '외부 테스트 관리자와 일반 관리자가 동시에 요청해도 서로 다른 표만 읽고 바꾼다',
  async () => {
    const tester = {
      id: TEST_ADMIN_ID,
      cookie: toAccessCookie(await signToken({ sub: TEST_ADMIN_ID })),
    };
    const exampleId = '00000000-0000-4000-8000-00000000da13';
    vi.stubEnv('WORKSPACE_WEB_ORIGIN', 'https://sphinxjudge.duckdns.org');
    try {
      const [demo, normal] = await Promise.all([
        read('/admin/members', tester),
        read('/admin/members', admin),
      ]);
      const examples = adminMembersSchema.parse(demo).members;
      expect(examples).toHaveLength(4);
      expect(examples.find((x) => x.id === TEST_ADMIN_ID)?.isAdmin).toBe(true);
      expect(
        adminMembersSchema
          .parse(normal)
          .members.find((x) => x.id === exampleId),
      ).toBeUndefined();
      expect(
        await getStatus('GET', '/admin/members/' + member.id, tester),
      ).toBe(404);
      expect(
        await getStatus(
          'PUT',
          '/admin/members/' + member.id + '/suspension',
          tester,
          { reason: '검증' },
        ),
      ).toBe(404);
      expect(await getStatus('GET', '/admin/generation', tester)).toBe(404);
      expect(
        adminOverviewSchema.parse(await read('/admin/overview', tester))
          .memberCount,
      ).toBe(4);
      expect(
        adminOrganizationsSchema.parse(
          await read('/admin/organizations', tester),
        ).organizations,
      ).toHaveLength(1);
      expect(
        adminProblemsSchema.parse(await read('/admin/problems', tester))
          .waiting,
      ).toHaveLength(1);
      const suspension = '/admin/members/' + exampleId + '/suspension';
      expect(
        await getStatus('PUT', suspension, tester, {
          reason: '예시 계정 정지',
        }),
      ).toBe(204);
      expect(await getStatus('DELETE', suspension, tester)).toBe(204);
      expect(await findLogs(exampleId)).toHaveLength(0);
      expect(await getStatus('GET', '/admin/members/' + exampleId, admin)).toBe(
        404,
      );
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
