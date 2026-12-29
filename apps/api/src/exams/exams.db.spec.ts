import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  companyExamsSchema,
  CONSENT_NOTICE_VERSION,
  consentKindSchema,
  examInviteSchema,
} from '@project-c/contracts';
import {
  type Database,
  examConsents,
  examInvites,
  memberships,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createExamRow,
  createInvite,
  createMember,
  createReviewer,
  registerInvite,
  type Member,
  testKeys,
} from '../identity/members.fixture.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

let app: INestApplication;
let baseUrl: string;
let db: Database;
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
  member = await createMember(db);
  other = await createMember(db);
});

afterAll(async () => {
  await app.close();
});

const ALL_CONSENTS = {
  consents: consentKindSchema.options,
  noticeVersion: CONSENT_NOTICE_VERSION,
};

function post(path: string, body: unknown, user?: Member): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { cookie: user?.cookie ?? '', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const claim = async (token: string, user?: Member, body = {}) =>
  (await post(`/invites/${token}/claim`, { ...ALL_CONSENTS, ...body }, user))
    .status;

const createSession = async (
  inviteToken: string,
  user?: Member,
  problemId = '1003',
) =>
  (
    await post(
      '/proctoring/sessions',
      { mode: 'exam', problemId, inviteToken },
      user,
    )
  ).status;

async function findInvite(token: string, user?: Member) {
  const response = await fetch(`${baseUrl}/invites/${token}`, {
    headers: { cookie: user?.cookie ?? '' },
  });
  return examInviteSchema.parse(await response.json());
}

test('초대는 누구나 보고, 처음 동의한 계정에 묶이며, 다른 계정은 거절한다', async () => {
  const token = await createInvite(db, null);
  expect(await findInvite(token)).toMatchObject({
    applicantName: '지원자',
    owner: 'none',
    hasConsented: false,
  });
  expect(await claim(token)).toBe(401);
  expect(await createSession(token, member)).toBe(403);

  expect(await claim(token, member)).toBe(204);
  // 응답을 받지 못해 다시 눌러도 된다.
  expect(await claim(token, member)).toBe(204);
  expect(await claim(token, other)).toBe(403);

  expect(await findInvite(token, member)).toMatchObject({
    owner: 'mine',
    hasConsented: true,
  });
  // 로그인하지 않았으면 누구에게 묶였는지 알 수 없다.
  expect((await findInvite(token)).owner).toBe('other');
  expect(await findInvite(token, other)).toMatchObject({
    owner: 'other',
    hasConsented: false,
  });
  expect(await createSession(token, other)).toBe(403);
  expect(await createSession(token)).toBe(401);
  expect(await createSession(token, member, '1007')).toBe(404);
  expect(await createSession(token, member)).toBe(201);
});

test('두 계정이 동시에 눌러도 하나에만 묶인다', async () => {
  const token = await createInvite(db, null);
  const statuses = await Promise.all([
    claim(token, member),
    claim(token, other),
  ]);
  expect(statuses.toSorted()).toEqual([204, 403]);
});

test('동의를 빠뜨리거나, 안내가 바뀌었거나, 기간이 아니면 묶지 않는다', async () => {
  const token = await createInvite(db, null);
  expect(await claim(token, member, { consents: ['records'] })).toBe(409);
  expect(await claim(token, member, { noticeVersion: '예전' })).toBe(409);
  expect((await findInvite(token)).owner).toBe('none');

  const closed = await createInvite(db, null, {
    startsOn: sql`current_date - 9`,
    endsOn: sql`current_date - 5`,
  });
  expect(await claim(closed, member)).toBe(409);
  expect((await findInvite(closed)).owner).toBe('none');

  const unproctored = await createInvite(db, null, { isProctored: false });
  expect(await claim(unproctored, member, { consents: ['records'] })).toBe(204);
});

test('동의한 항목을 회원, 안내의 버전과 함께 한 번만 남긴다', async () => {
  const token = await createInvite(db, null);
  await claim(token, member);
  await claim(token, member);
  const saved = await db
    .select({
      kind: examConsents.kind,
      userId: examConsents.userId,
      noticeVersion: examConsents.noticeVersion,
    })
    .from(examConsents)
    .innerJoin(examInvites, eq(examInvites.id, examConsents.inviteId))
    .where(eq(examInvites.token, token));
  expect(saved.map(({ kind }) => kind).toSorted()).toEqual(
    consentKindSchema.options.toSorted(),
  );
  expect(new Set(saved.map(({ userId }) => userId))).toEqual(
    new Set([member.id]),
  );
  expect(new Set(saved.map((row) => row.noticeVersion))).toEqual(
    new Set([CONSENT_NOTICE_VERSION]),
  );
});

test('끝낸 초대로는 다시 응시할 수 없고, 시작한 초대는 마감이 지나도 이어서 본다', async () => {
  const token = await createInvite(db, member, {
    startsOn: sql`current_date - 9`,
    endsOn: sql`current_date - 5`,
  });
  expect(await createSession(token, member)).toBe(409);
  await db
    .update(examInvites)
    .set({ state: 'in-progress', startedAt: sql`now()` })
    .where(eq(examInvites.token, token));
  expect(await createSession(token, member)).toBe(201);
  await db
    .update(examInvites)
    .set({ state: 'completed', finishedAt: sql`now()` })
    .where(eq(examInvites.token, token));
  expect(await createSession(token, member)).toBe(409);
});

test('담당자는 속한 기업의 시험만 본다', async () => {
  const mine = await createExamRow(db, { name: '우리 시험' });
  await createExamRow(db, { name: '다른 기업의 시험' });
  await db
    .insert(memberships)
    .values({ organizationId: mine.organizationId, userId: member.id });
  await db.insert(examInvites).values({
    examId: mine.id,
    token: `test-${mine.id}`,
    applicantName: '지원자 A',
    state: 'completed',
    startedAt: sql`now() - interval '74 minutes'`,
    finishedAt: sql`now()`,
  });
  const find = (user?: Member) =>
    fetch(`${baseUrl}/company/exams`, {
      headers: { cookie: user?.cookie ?? '' },
    });

  const { exams } = companyExamsSchema.parse(await (await find(member)).json());
  expect(exams).toMatchObject([
    {
      id: mine.id,
      applicants: [{ name: '지원자 A', state: 'completed', usedMinutes: 74 }],
    },
  ]);
  const none = companyExamsSchema.parse(await (await find(other)).json());
  expect(none).toMatchObject({ organizations: [], exams: [] });
  expect((await find()).status).toBe(401);
});

test('채용 공고, 평가 초대, 전형 변경 이력은 소속 기업 안에서만 공유한다', async () => {
  const owner = await createReviewer(db);
  const outsider = await createReviewer(db);
  const path = '/company/recruiting/' + owner.organizationId;
  const read = () =>
    fetch(baseUrl + path, { headers: { cookie: owner.cookie } }).then((r) =>
      r.json(),
    );
  const open = {
    type: 'open',
    title: '[공개채용] 신입 개발자',
    department: '개발',
    experience: '신입',
    employment: '정규직',
    intake: '접수 예정',
    description: '',
    examId: owner.examId,
  };
  expect((await post(path, open)).status).toBe(401);
  expect((await post(path, open, outsider)).status).toBe(404);
  expect(
    (await post(path, { ...open, examId: outsider.examId }, owner)).status,
  ).toBe(404);
  await registerInvite(db, owner, crypto.randomUUID());
  const response = await post(path, open, owner);
  expect(response.status).toBe(201);
  const { id: jobId } = await response.json();
  for (let i = 0; i < 2; i++)
    expect((await post(path, { type: 'import', jobId }, owner)).status).toBe(
      201,
    );
  const { people, jobs } = await read();
  expect(jobs[0]).toMatchObject({
    title: open.title,
    department: '개발',
    experience: '신입',
    employment: '정규직',
    intake: '접수 예정',
  });
  expect(new Date(jobs[0].createdAt).toISOString()).toBe(jobs[0].createdAt);
  const edit = {
    ...open,
    type: 'edit',
    jobId,
    previousTitle: open.title,
    previousDescription: open.description,
    revision: 0,
  };
  expect((await post(path, { ...edit, intake: '오류' }, owner)).status).toBe(
    400,
  );
  expect((await post(path, { ...edit, intake: '접수 중' }, owner)).status).toBe(
    201,
  );
  expect((await read()).jobs[0]).toMatchObject({
    intake: '접수 중',
    closed: false,
    createdAt: jobs[0].createdAt,
  });
  expect(jobs[0]).not.toHaveProperty('recruitmentType');
  expect(people).toHaveLength(1);
  const action = {
    type: 'update',
    personId: people[0].id,
    revision: 0,
    inviteId: people[0].inviteId,
    stage: '면접',
    note: '리뷰 완료',
  };
  expect(
    (
      await post(
        '/company/recruiting/' + outsider.organizationId,
        action,
        outsider,
      )
    ).status,
  ).toBe(404);
  expect((await post(path, action, owner)).status).toBe(201);
  expect((await post(path, action, owner)).status).toBe(409);
  const saved = await read();
  expect(saved.people[0].stage).toBe('면접');
  expect(saved.events[0].message).toContain('리뷰 완료');
  expect(JSON.stringify(saved)).not.toContain('token');
});
