import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  assessmentDataSchema,
  companyExamsSchema,
  hiringDataSchema,
  type HiringAction,
  type HiringData,
} from '@project-c/contracts';
import {
  type Database,
  assessmentPlans,
  exams,
  memberships,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createExamRow,
  createMember,
  type Member,
  testKeys,
} from '../identity/members.fixture.js';
import { createPlan } from './plan.fixture.js';

let app: INestApplication;
let db: Database;
let url: string;
let owner: Member;
let outsider: Member;
let org: string;
let examId: string;
let jobId: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  url = (await app.getUrl()) + '/api';
  db = app.get<Database>(DATABASE);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  owner = await createMember(db);
  outsider = await createMember(db);
  ({ id: examId, organizationId: org } = await createExamRow(db));
  await db
    .insert(memberships)
    .values({ organizationId: org, userId: owner.id });
  jobId = await openJob(examId);
});

function call(path: string, member: Member, input?: unknown) {
  return fetch(url + path, {
    method: input ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', cookie: member.cookie },
    body: JSON.stringify(input),
  });
}

function act(action: HiringAction, member = owner) {
  return call('/company/recruiting/' + org, member, action);
}

async function read(): Promise<HiringData> {
  const response = await call('/company/recruiting/' + org, owner);
  expect(response.status).toBe(200);
  return hiringDataSchema.parse(await response.json());
}

async function openJob(linkedExamId: string | null): Promise<string> {
  const response = await act({
    type: 'open',
    title: '백엔드 채용',
    description: '',
    idealCandidate: '정확한 사람',
    ownerId: null,
    reviewerId: null,
    stages: ['서류', 'AI 평가', '면접', '합격', '불합격'],
    examId: linkedExamId,
  });
  expect(response.status).toBe(201);
  return (await response.json()).id;
}

async function addPeople(names: readonly string[], job = jobId) {
  for (const name of names) {
    const response = await act({ type: 'add', jobId: job, name, email: '' });
    expect(response.status).toBe(201);
  }
  const { people } = await read();
  return names.map((name) => people.find((p) => p.name === name)!);
}

test('고른 지원자마다 자기 응시 링크가 생기고 AI 평가 단계로 옮겨진다', async () => {
  const [kim, lee, park] = await addPeople(['김하나', '이두리', '박세찬']);

  const response = await act({
    type: 'invite',
    jobId,
    personIds: [kim.id, lee.id],
  });

  expect(response.status).toBe(201);
  const { people, invites, events } = await read();
  const { exams: listed } = companyExamsSchema.parse(
    await (await call('/company/exams', owner)).json(),
  );
  for (const person of [kim, lee]) {
    const saved = people.find(({ id }) => id === person.id);
    expect(saved).toMatchObject({ stage: 'AI 평가', revision: 1 });
    const invite = invites.find(({ id }) => id === saved?.inviteId);
    expect(invite).toMatchObject({
      examId,
      name: person.name,
      state: 'not-started',
    });
    const token = listed
      .find(({ id }) => id === examId)
      ?.applicants.find(({ id }) => id === invite?.id)?.inviteToken;
    const opened = await call('/invites/' + token, outsider);
    expect(await opened.json()).toMatchObject({ applicantName: person.name });
    expect(events.find(({ personId }) => personId === person.id)?.message).toBe(
      '서류 → AI 평가 · 응시 링크 생성',
    );
  }
  expect(people.find(({ id }) => id === park.id)).toMatchObject({
    stage: '서류',
    inviteId: null,
  });
});

test('한 명이라도 초대할 수 없으면 아무도 초대하지 않는다', async () => {
  const [kim, lee, park] = await addPeople(['김하나', '이두리', '박세찬']);
  await act({ type: 'invite', jobId, personIds: [kim.id] });
  await act({
    type: 'update',
    personId: park.id,
    revision: 0,
    stage: '면접',
    note: '',
    inviteId: null,
  });
  const otherJob = await openJob(null);
  const [other] = await addPeople(['최다른'], otherJob);
  const before = await read();

  for (const blocked of [kim.id, park.id, other.id, randomUUID()]) {
    const response = await act({
      type: 'invite',
      jobId,
      personIds: [lee.id, blocked],
    });
    expect(response.status).toBe(409);
  }
  const both = await act({
    type: 'invite',
    jobId: otherJob,
    personIds: [other.id],
  });

  expect(both.status).toBe(409);
  expect(await read()).toEqual(before);
});

test('같은 지원자를 동시에 초대해도 링크는 하나만 생긴다', async () => {
  const [kim] = await addPeople(['김하나']);
  const action: HiringAction = { type: 'invite', jobId, personIds: [kim.id] };

  const statuses = (await Promise.all([act(action), act(action)])).map(
    ({ status }) => status,
  );

  expect(statuses.toSorted()).toEqual([201, 409]);
  expect((await read()).invites).toHaveLength(1);
});

test('초대와 전형 변경이 겹쳐도 서버 오류 없이 하나씩 처리한다', async () => {
  const names = Array.from({ length: 12 }, (_, i) => '지원자' + i);
  const people = await addPeople(names);

  const responses = await Promise.all(
    people.flatMap(({ id }) => [
      act({ type: 'invite', jobId, personIds: [id] }),
      act({
        type: 'update',
        personId: id,
        revision: 0,
        stage: '서류',
        note: '확인',
        inviteId: null,
      }),
    ]),
  );

  // 늦게 처리한 쪽은 바뀐 지원자를 보고 409로 거절할 수 있다.
  expect(
    responses.map(({ status }) => status).filter((s) => s !== 201 && s !== 409),
  ).toEqual([]);
});

test('다른 기업의 담당자, 마감한 공고, 끝난 시험으로는 초대할 수 없다', async () => {
  const [kim] = await addPeople(['김하나']);
  const action: HiringAction = { type: 'invite', jobId, personIds: [kim.id] };

  expect((await act(action, outsider)).status).toBe(404);
  await act({ type: 'close', jobId, closed: true });
  expect((await act(action)).status).toBe(409);
  await act({ type: 'close', jobId, closed: false });
  await db
    .update(exams)
    .set({ endsOn: sql`(now() at time zone 'Asia/Seoul')::date - 1` })
    .where(eq(exams.id, examId));
  expect((await act(action)).status).toBe(409);

  expect((await read()).invites).toEqual([]);
});

test('담당자와 평가자로 지정되지 않은 기업 구성원도 지원자 등록과 AI 평가 생성이 가능하다', async () => {
  const member = await createMember(db);
  await db
    .insert(memberships)
    .values({ organizationId: org, userId: member.id });
  const job = await openJob(null);
  const add = { type: 'add', jobId: job, name: '지원자', email: '' } as const;
  expect((await act(add, outsider)).status).toBe(404);
  expect((await act(add, member)).status).toBe(201);

  const round = {
    type: 'round',
    jobId: job,
    definition: createPlan(),
  } as const;
  expect((await act(round, outsider)).status).toBe(404);
  expect((await act(round, member)).status).toBe(201);
  const input = {
    organizationId: org,
    openingId: job,
    assessment: { ...createPlan(), applicants: [] },
    revision: 0,
  };
  expect((await call('/company/assessments', member, input)).status).toBe(201);
});

test('공고의 평가는 지원자 없이 발행하고, 나중에 초대한 지원자도 평가 관리에 나온다', async () => {
  const job = await openJob(null);
  const assessment = { ...createPlan(), applicants: [], isProctored: true };
  const input = { organizationId: org, assessment, revision: 0 };
  const path = '/company/assessments/' + assessment.id;

  // 공고가 없으면 나중에 초대할 곳이 없다.
  expect((await call('/company/assessments', owner, input)).status).toBe(400);
  expect(
    (
      await call('/company/assessments', owner, {
        ...input,
        openingId: job,
      })
    ).status,
  ).toBe(201);
  const [kim] = await addPeople(['김하나'], job);
  await act({ type: 'invite', jobId: job, personIds: [kim.id] });

  const { people } = await read();
  const inviteId = people.find(({ id }) => id === kim.id)?.inviteId;
  const data = assessmentDataSchema.parse(
    await (await call(path, owner)).json(),
  );
  expect(data.assessments[0].applicants).toEqual([
    { id: inviteId, name: '김하나' },
  ]);
  expect(Object.keys(data.invites)).toEqual([inviteId]);
  const report = await call(path + '/applicants/' + inviteId, owner);
  expect(
    assessmentDataSchema.parse(await report.json()).assessments[0].applicants,
  ).toEqual([{ id: inviteId, name: '김하나' }]);
  expect((await call(path + '/applicants/' + randomUUID(), owner)).status).toBe(
    404,
  );
  const company = companyExamsSchema.parse(
    await (await call('/company/exams', owner)).json(),
  );
  expect(company.exams.find(({ id }) => id === assessment.id)?.opening).toEqual(
    { id: job, organizationId: org, title: expect.any(String) },
  );
  const [plan] = await db
    .select({ definition: assessmentPlans.definition })
    .from(assessmentPlans)
    .where(eq(assessmentPlans.id, assessment.id));
  expect(plan.definition).toMatchObject({ applicants: [] });
});

test('서류에서 선택한 30명만 평가 배정 없이 면접으로 일괄 이동한다', async () => {
  const people = await addPeople(
    Array.from({ length: 31 }, (_, i) => '면접후보' + i),
  );
  const targets = people
    .slice(0, 30)
    .map(({ id, revision }) => ({ id, revision }));
  const interviews = targets.map((p) => p.id);
  const action = {
    type: 'batch',
    operation: 'interview',
    jobId,
    targets,
    interviews,
    note: '',
  } as const;
  expect(
    (await act({ ...action, interviews: interviews.slice(1) })).status,
  ).toBe(409);
  expect((await act(action)).status).toBe(201);
  expect((await act(action)).status).toBe(409);
  const data = await read();
  for (const person of people) {
    const moved = interviews.includes(person.id);
    expect(data.people.find((p) => p.id === person.id)).toMatchObject({
      stage: moved ? '면접' : '서류',
      revision: person.revision + Number(moved),
      inviteId: null,
    });
    expect(data.entries.some((e) => e.personId === person.id)).toBe(false);
  }
});
