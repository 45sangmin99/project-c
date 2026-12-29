import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type Database,
  openings,
  memberships,
  organizations,
  applications,
  hiringTrials,
  examInvites,
  hiringEvents,
} from '@project-c/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createMember,
  testKeys,
  createInvite,
} from '../identity/members.fixture.js';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let app: INestApplication,
  db: Database,
  url: string,
  root: string,
  jobId: string,
  owner: string,
  reviewer: string,
  other: string;
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: true });
  await app.listen(0, '127.0.0.1');
  db = app.get<Database>(DATABASE);
  const [a, b, c] = await Promise.all([
    createMember(db),
    createMember(db),
    createMember(db),
  ]);
  owner = a.cookie;
  reviewer = b.cookie;
  other = c.cookie;
  const [org] = await db
    .insert(organizations)
    .values({ name: '공채 테스트', contact: 'hr@example.invalid' })
    .returning();
  await db
    .insert(memberships)
    .values([a, b].map((m) => ({ organizationId: org.id, userId: m.id })));
  const [job] = await db
    .insert(openings)
    .values({
      organizationId: org.id,
      title: '신입',
      description: '',
      ownerId: a.id,
      reviewerId: b.id,
    })
    .returning();
  jobId = job.id;
  root = (await app.getUrl()) + '/api/company/recruiting/' + org.id;
  url = root + '/jobs/' + job.id + '/applicants';
});
afterAll(async () => {
  await app.close();
});
function send(path: string, body: unknown, cookie = owner, method = 'POST') {
  return fetch(path, {
    method,
    headers: {
      cookie,
      'x-sphinx-request': 'hiring',
      'content-type':
        typeof body === 'string' ? 'text/csv' : 'application/json',
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
test('공고 소속, 쓰기 권한, 기존 등록 API, 입력 검증', async () => {
  const path = url + '/imports?dryRun=true';
  const row = {
    name: '지원자',
    email: 'test@example.invalid',
    position: '서버',
    screeningScore: 79,
  };
  expect((await send(path, [row], '')).status).toBe(401);
  expect((await send(path, [row], other)).status).toBe(404);
  expect((await send(path, [row], reviewer)).status).toBe(403);
  expect(
    (
      await send(
        root,
        { type: 'add', jobId, name: '테스터', email: '' },
        reviewer,
      )
    ).status,
  ).toBe(403);
  expect(
    (await send(path.replace(jobId, crypto.randomUUID()), [row])).status,
  ).toBe(404);
  expect(
    (
      await fetch(path, {
        method: 'POST',
        headers: { cookie: owner, 'content-type': 'application/json' },
        body: '[]',
      })
    ).status,
  ).toBe(403);
  expect(
    await (
      await send(path, [
        row,
        { ...row, email: 'TEST@example.invalid' },
        { ...row, screeningScore: 102 },
      ])
    ).json(),
  ).toMatchObject({ errorCount: 2, inserted: 0 });
  expect((await send(path.replace('true', 'false'), [row, row])).status).toBe(
    400,
  );
  expect((await send(path, '잘못된 헤더')).status).toBe(400);
  expect((await send(path, 'a'.repeat(1048577))).status).toBe(413);
  expect((await send(path, Array(5001).fill(row))).status).toBe(400);
});
test('CSV 4165명 등록, 필터링, 잘못된 ID 혼입 시 롤백, 986명 이동과 재조회', async () => {
  const csv = execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL('../../../../docs/examples/applicants.mjs', import.meta.url),
      ),
    ],
    { encoding: 'utf8' },
  );
  const path = url + '/imports?dryRun=';
  expect(await (await send(path + 'true', csv)).json()).toMatchObject({
    total: 4165,
    errorCount: 0,
    inserted: 0,
  });
  expect(
    await (await fetch(url, { headers: { cookie: owner } })).json(),
  ).toMatchObject({ items: [] });
  expect(await (await send(path + 'false', csv)).json()).toMatchObject({
    inserted: 4165,
  });
  expect((await send(path + 'false', csv)).status).toBe(409);
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const res = await fetch(url + (cursor ? '?after=' + cursor : ''), {
      headers: { cookie: reviewer },
    });
    const page: {
      items: { id: string; screeningScore: number }[];
      next: string | null;
    } = await res.json();
    ids.push(
      ...page.items.filter((p) => p.screeningScore >= 73).map((p) => p.id),
    );
    cursor = page.next;
  } while (cursor);
  expect(ids).toHaveLength(986);
  const move = (personIds: string[], cookie = owner) =>
    send(url, { from: '서류', to: 'AI 평가', personIds }, cookie, 'PATCH');
  expect((await move(ids, reviewer)).status).toBe(403);
  expect((await move([...ids, crypto.randomUUID()])).status).toBe(409);
  expect(await (await move(ids)).json()).toEqual({ moved: 986 });
  expect((await move(ids)).status).toBe(409);
  const rows = await db
    .select({ stage: applications.stage, invite: applications.inviteId })
    .from(applications)
    .where(eq(applications.jobId, jobId));
  expect(rows.filter((p) => p.stage === '서류')).toHaveLength(3179);
  expect(rows.filter((p) => p.stage === 'AI 평가' && !p.invite)).toHaveLength(
    986,
  );

  const clear = url + '/removals';
  const preview = await (await send(clear, { scope: 'all' })).json();
  expect(preview).toMatchObject({ count: 4165, deleted: 0 });
  const confirmation = { snapshot: preview.snapshot, count: preview.count };
  expect(
    await (await send(clear, { scope: 'all', confirmation })).json(),
  ).toMatchObject({ deleted: 4165 });
  expect((await send(clear, { scope: 'all', confirmation })).status).toBe(409);
  expect(
    (await (await fetch(url, { headers: { cookie: owner } })).json()).items,
  ).toHaveLength(0);
}, 30000);

test('JSON 동시 등록, 다른 공고의 지원자 혼입, 담당자 변경과 마감', async () => {
  const create = await send(root, {
    type: 'open',
    title: '두 번째 공고',
    description: '',
    examId: null,
  });
  expect(create.status).toBe(201);
  const { id } = await create.json();
  const second = url.replace(jobId, id);
  const path = second + '/imports?dryRun=false';
  const row = {
    name: '김지원',
    position: '서버',
    screeningScore: 0,
    email: 'json@example.invalid',
  };
  const responses = await Promise.all([send(path, [row]), send(path, [row])]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  const first = await (
    await fetch(second, { headers: { cookie: owner } })
  ).json();
  expect(first.items).toHaveLength(1);
  const personIds = [first.items[0].id];
  const patch = { from: '서류', to: 'AI 평가', personIds };
  expect((await send(url, patch, owner, 'PATCH')).status).toBe(409);
  expect(
    (
      await send(
        root,
        {
          type: 'update',
          personId: personIds[0],
          stage: 'AI 평가',
          inviteId: null,
          note: '',
          revision: 0,
        },
        reviewer,
      )
    ).status,
  ).toBe(403);
  const [opening] = await db
    .select()
    .from(openings)
    .where(eq(openings.id, jobId));
  expect(
    (
      await send(root, {
        type: 'edit',
        jobId: id,
        ownerId: opening.reviewerId,
        revision: 0,
        title: '두 번째 공고',
        previousTitle: '두 번째 공고',
        previousDescription: '',
        description: '',
      })
    ).status,
  ).toBe(201);
  expect((await send(second, patch, owner, 'PATCH')).status).toBe(403);
  expect(
    (await send(root, { type: 'close', jobId: id, closed: true }, reviewer))
      .status,
  ).toBe(201);
  expect((await send(second, patch, reviewer, 'PATCH')).status).toBe(409);
  expect((await send(path, [row], reviewer)).status).toBe(409);
});

test('선택과 전체 삭제의 권한, 재확인, 공고 격리와 초대 보호', async () => {
  const newJob = async () =>
    (
      await (
        await send(root, {
          type: 'open',
          title: '삭제 테스트',
          description: '',
          examId: null,
        })
      ).json()
    ).id as string;
  const id = await newJob();
  const sibling = await newJob();
  const token = await createInvite(db, null);
  const [invite] = await db
    .select({ id: examInvites.id })
    .from(examInvites)
    .where(eq(examInvites.token, token));
  const [a, b, c, d, e] = await db
    .insert(applications)
    .values([
      { jobId: id, name: '가' },
      { jobId: id, name: '나' },
      { jobId: id, name: '다', inviteId: invite.id },
      { jobId: id, name: '라' },
      { jobId: sibling, name: '마' },
    ])
    .returning({ id: applications.id });
  await db.insert(hiringTrials).values({ personId: d.id });
  const path = url.replace(jobId, id) + '/removals';
  const all = { scope: 'all' };
  const selected = { scope: 'selected', personIds: [a.id] };
  expect((await send(path, {})).status).toBe(400);
  expect((await send(path + '?dryRun=true', all)).status).toBe(400);
  expect((await send(path, { ...all, personIds: [a.id] })).status).toBe(400);
  expect((await send(path, { scope: 'selected', personIds: [] })).status).toBe(
    400,
  );
  expect((await send(path, all, reviewer)).status).toBe(403);
  expect((await send(path, all, other)).status).toBe(404);
  expect(
    (await send(path, { scope: 'selected', personIds: [a.id, e.id] })).status,
  ).toBe(409);
  const before = await (await send(path, all)).json();
  expect(before).toMatchObject({
    total: 4,
    protected: 2,
    count: 2,
    deleted: 0,
  });
  const { count, snapshot } = await (await send(path, selected)).json();
  expect(
    (await send(path, { ...selected, confirmation: { count: 2, snapshot } }))
      .status,
  ).toBe(409);
  expect(
    await (
      await send(path, { ...selected, confirmation: { count, snapshot } })
    ).json(),
  ).toMatchObject({ deleted: 1 });
  expect(
    (
      await send(path, {
        ...all,
        confirmation: { count: before.count, snapshot: before.snapshot },
      })
    ).status,
  ).toBe(409);
  const current = await (await send(path, all)).json();
  expect(
    await (
      await send(path, {
        ...all,
        confirmation: { count: current.count, snapshot: current.snapshot },
      })
    ).json(),
  ).toMatchObject({ deleted: 1, protected: 2 });
  const kept = await db
    .select({ id: applications.id })
    .from(applications)
    .where(eq(applications.jobId, id));
  expect(kept.map((p) => p.id).sort()).toEqual([c.id, d.id].sort());
  expect(
    await db
      .select({ id: applications.id })
      .from(applications)
      .where(eq(applications.jobId, sibling)),
  ).toEqual([e]);
  expect(
    await db
      .select({ id: hiringEvents.id })
      .from(hiringEvents)
      .where(eq(hiringEvents.personId, b.id)),
  ).toHaveLength(0);
});
