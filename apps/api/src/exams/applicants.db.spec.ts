import { applicantMatchesSchema, hiringDataSchema } from '@project-c/contracts';
import { hiringEntries, hiringRounds } from '@project-c/database';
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
import { eq, inArray } from 'drizzle-orm';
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
  expect((await send(path, [row], reviewer)).status).toBe(200);
  expect(
    (await send(root, { type: 'add', jobId, name: '테스터', email: '' }, other))
      .status,
  ).toBe(404);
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
  const body =
    '이름,이메일,지원 직무,서류 평가 점수,지원서\n이서류,doc@example.invalid,개발,88,"프로젝트 경험\n결제 기능 개발"';
  expect((await send(path + 'true', body)).status).toBe(200);
  expect(await (await send(path + 'true', csv)).json()).toMatchObject({
    total: 4165,
    errorCount: 0,
    inserted: 0,
  });
  expect(
    await (await fetch(url, { headers: { cookie: owner } })).json(),
  ).toMatchObject({ items: [] });
  expect(
    await (await send(path + 'false', csv, reviewer)).json(),
  ).toMatchObject({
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
  expect((await move(ids, other)).status).toBe(404);
  expect((await move([...ids, crypto.randomUUID()])).status).toBe(409);
  expect(await (await move(ids, reviewer)).json()).toEqual({ moved: 986 });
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
    applicationText: '프로젝트 경험과 지원 동기',
  };
  const responses = await Promise.all([send(path, [row]), send(path, [row])]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  const first = await (
    await fetch(second, { headers: { cookie: owner } })
  ).json();
  expect(first.items).toHaveLength(1);
  const personIds = [first.items[0].id];
  expect(first.items[0]).not.toHaveProperty('applicationText');
  const readApplication = (base: string, cookie: string) =>
    fetch(base + '/' + personIds[0], { headers: { cookie } });
  const detail = await readApplication(second, owner);
  expect(detail.headers.get('cache-control')).toContain('no-store');
  expect(await detail.json()).toEqual({ applicationText: row.applicationText });
  expect((await readApplication(second, other)).status).toBe(404);
  expect((await readApplication(url, owner)).status).toBe(404);
  const patch = { from: '서류', to: 'AI 평가', personIds };
  expect((await send(url, patch, owner, 'PATCH')).status).toBe(409);
  expect(
    (
      await send(
        root,
        {
          type: 'update',
          personId: personIds[0],
          stage: '서류',
          inviteId: null,
          note: '검토 완료',
          revision: 0,
        },
        reviewer,
      )
    ).status,
  ).toBe(201);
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
  expect((await send(second, patch, owner, 'PATCH')).status).toBe(200);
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
  expect((await send(path, all, reviewer)).status).toBe(200);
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

test('지원서 상세, 메모와 전형 변경을 재조회하고 중복 배정과 다른 공고 접근을 차단한다', async () => {
  const open = async () =>
    (
      await (
        await send(root, {
          type: 'open',
          title: '평가 관리',
          description: '',
          examId: null,
        })
      ).json()
    ).id as string;
  const id = await open(),
    sibling = await open();
  const [p] = await db
    .insert(applications)
    .values({
      jobId: id,
      name: '김서연',
      stage: 'AI 평가',
      profile: { role: '개발' },
    })
    .returning();
  const [round] = await db
    .insert(hiringRounds)
    .values({ jobId: id, title: '공통 평가' })
    .returning();
  const [foreign] = await db
    .insert(hiringRounds)
    .values({ jobId: sibling, title: '다른 평가' })
    .returning();
  const targets = (revision: number) => [{ id: p.id, revision }];
  const action = {
    type: 'batch',
    operation: 'memo',
    jobId: id,
    targets: targets(0),
    note: '다음 회의에서 검토',
  };
  expect((await send(root, action, other)).status).toBe(404);
  expect((await send(root, action, reviewer)).status).toBe(201);
  expect((await send(root, action)).status).toBe(409);
  const assign = {
    type: 'assign',
    jobId: id,
    targets: targets(1),
    roundId: round.id,
    start: new Date(Date.now() - 60000).toISOString(),
    end: new Date(Date.now() + 60000).toISOString(),
  };
  expect((await send(root, { ...assign, roundId: foreign.id })).status).toBe(
    409,
  );
  expect((await send(root, assign, reviewer)).status).toBe(201);
  expect((await send(root, { ...assign, targets: targets(2) })).status).toBe(
    409,
  );
  const batch = (operation: string, revision: number) =>
    send(root, {
      ...action,
      operation,
      previous: 'AI 평가',
      note: '',
      targets: targets(revision),
    });
  expect((await batch('remind', 2)).status).toBe(201);
  expect((await batch('remind', 3)).status).toBe(409);
  expect((await batch('interview', 3)).status).toBe(409);
  expect((await batch('reject', 3)).status).toBe(201);
  expect((await batch('restore', 4)).status).toBe(201);
  const data = hiringDataSchema.parse(
    await (await fetch(root, { headers: { cookie: owner } })).json(),
  );
  expect(data.people.find((row) => row.id === p.id)).toMatchObject({
    stage: 'AI 평가',
    revision: 5,
    memo: action.note,
    hasProfile: true,
  });
  expect(data.entries.find((row) => row.personId === p.id)).toMatchObject({
    roundId: round.id,
    reminded: true,
    state: '미응시',
  });
  const detail = await fetch(url.replace(jobId, id) + '/' + p.id, {
    headers: { cookie: owner },
  });
  expect(await detail.json()).toMatchObject({ profile: { role: '개발' } });
});

test('지원서 검색은 공고와 권한을 지키고 조건에 맞는 ID만 반환한다', async () => {
  const [job, otherJob] = await db
    .insert(openings)
    .values(
      ['리서치', '디자인'].map((title) => ({
        title,
        organizationId: root.split('/').at(-1)!,
        description: '',
      })),
    )
    .returning({ id: openings.id });
  const path = root + '/jobs/' + job.id + '/applicants/search';
  const [structured, plain, missing] = await db
    .insert(applications)
    .values([
      {
        jobId: job.id,
        name: '사례 하나',
        profile: {
          rows: [
            {
              label: '검색 서비스',
              body: '응답 시간을 3초에서 1초로 줄였습니다.',
              reason: '비공개 의견',
            },
          ],
        },
      },
      {
        jobId: job.id,
        name: '사례 둘',
        applicationText: '검색 API를 만들고 UI를 개선했습니다.',
      },
      { jobId: job.id, name: '사례 셋', memo: '검색 서비스 담당' },
      { jobId: otherJob.id, name: '다른 공고', applicationText: '검색 기능' },
    ])
    .returning({ id: applications.id });
  const query = { filter: { terms: [['검색']] } };
  expect((await send(path, query, '')).status).toBe(401);
  expect((await send(path, query, other)).status).toBe(404);
  expect((await send(path, { filter: { terms: [] } })).status).toBe(400);
  expect(
    (await send(path, { filter: { terms: [['검색']], wrong: 1 } })).status,
  ).toBe(400);
  expect(
    (
      await fetch(path, {
        method: 'POST',
        headers: { cookie: owner, 'content-type': 'application/json' },
        body: JSON.stringify(query),
      })
    ).status,
  ).toBe(403);
  const response = await send(path, query, reviewer);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toEqual({
    matches: [structured.id, plain.id].sort(),
    missing: [missing.id],
    next: null,
  });
  expect(
    await (
      await send(path, { filter: { terms: [['검색']], evidence: 'change' } })
    ).json(),
  ).toMatchObject({ matches: [structured.id] });
  expect(
    await (await send(path, { filter: { terms: [['비공개 의견']] } })).json(),
  ).toMatchObject({ matches: [] });
  expect(
    await (
      await send(path, {
        filter: { terms: [['검색'], ['API', '앱']], exclude: ['줄였습니다'] },
      })
    ).json(),
  ).toMatchObject({ matches: [plain.id] });
});

test('지원서 검색이 페이지 경계의 일치·미확인 건을 빠짐없이 한 번만 반환한다', async () => {
  const [job] = await db
    .insert(openings)
    .values({
      title: '검색 경계',
      organizationId: root.split('/').at(-1)!,
      description: '',
    })
    .returning({ id: openings.id });
  const path = root + '/jobs/' + job.id + '/applicants/search';
  const records = Array.from({ length: 1003 }, (_, index) => ({
    id: crypto.randomUUID(),
    jobId: job.id,
    name: '지원 ' + index,
    applicationText:
      index % 3 === 0
        ? null
        : index % 3 === 1
          ? '부하 테스트를 수행했습니다.'
          : '부하 테스트를 실행하지 않았습니다.',
  })).sort((a, b) => a.id.localeCompare(b.id));
  await db.insert(applications).values(records);
  const filter = { terms: [['부하 테스트']], performed: true };
  const first = applicantMatchesSchema.parse(
    await (await send(path, { filter })).json(),
  );
  expect(first.next).toBe(records[999].id);
  const second = applicantMatchesSchema.parse(
    await (await send(path, { filter, after: first.next })).json(),
  );
  expect(second.next).toBeNull();
  expect([...first.matches, ...second.matches]).toEqual(
    records.filter((p) => p.applicationText?.includes('수행')).map((p) => p.id),
  );
  expect([...first.missing, ...second.missing]).toEqual(
    records.filter((p) => p.applicationText == null).map((p) => p.id),
  );
});

test('초대 전 500명과 이미 배정된 88명은 평가를 보존하며 한 번에 왕복 이동한다', async () => {
  const id = (
    await (
      await send(root, {
        type: 'open',
        title: '일괄 이동',
        description: '',
        examId: null,
      })
    ).json()
  ).id as string;
  const group = await db
    .insert(applications)
    .values(
      Array.from({ length: 588 }, (_, i) => ({
        jobId: id,
        name: '지원자' + i,
        stage: 'AI 평가',
      })),
    )
    .returning({ id: applications.id, revision: applications.revision });
  const [round] = await db
    .insert(hiringRounds)
    .values({ jobId: id, title: '기존 평가' })
    .returning();
  const entries = await db
    .insert(hiringEntries)
    .values(
      group.slice(500).map((p) => ({
        personId: p.id,
        roundId: round.id,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 60000),
      })),
    )
    .returning();
  const back = {
    type: 'batch',
    operation: 'return',
    jobId: id,
    targets: group,
    note: '',
  };
  expect((await send(root, back)).status).toBe(201);
  expect((await send(root, back)).status).toBe(409);
  const read = () =>
    db
      .select({ stage: applications.stage })
      .from(applications)
      .where(eq(applications.jobId, id));
  expect((await read()).filter((p) => p.stage === '서류')).toHaveLength(588);
  const response = await send(
    url.replace(jobId, id),
    { from: '서류', to: 'AI 평가', personIds: group.map((p) => p.id) },
    owner,
    'PATCH',
  );
  expect(await response.json()).toEqual({ moved: 588 });
  expect((await read()).filter((p) => p.stage === 'AI 평가')).toHaveLength(588);
  const after = await db
    .select()
    .from(hiringEntries)
    .where(eq(hiringEntries.roundId, round.id));
  expect(new Set(after)).toEqual(new Set(entries));
});

test('서류 500명 이동과 100명 메모 추가는 같은 명단에서 한 번만 반영된다', async () => {
  const id = (
    await (
      await send(root, {
        type: 'open',
        title: '서류와 메모',
        description: '',
        examId: null,
      })
    ).json()
  ).id as string;
  const group = await db
    .insert(applications)
    .values(
      Array.from({ length: 501 }, (_, i) => ({
        jobId: id,
        name: '지원자' + i,
        stage: '서류',
        memo: i % 2 === 0 ? '기존 기록' : '',
      })),
    )
    .returning({ id: applications.id, memo: applications.memo });
  const people = group.slice(0, 500).map((p) => p.id);
  const chosen = people.slice(0, 100);
  const patch = (ids: string[], text = '서류전형 우수자', personIds = people) =>
    send(
      url.replace(jobId, id),
      {
        from: '서류',
        to: 'AI 평가',
        personIds,
        memo: { personIds: ids, text },
      },
      owner,
      'PATCH',
    );
  const read = () =>
    db
      .select({
        id: applications.id,
        stage: applications.stage,
        revision: applications.revision,
        memo: applications.memo,
      })
      .from(applications)
      .where(eq(applications.jobId, id));
  const history = () =>
    db
      .select({ id: hiringEvents.personId, message: hiringEvents.message })
      .from(hiringEvents)
      .where(
        inArray(
          hiringEvents.personId,
          group.map((p) => p.id),
        ),
      );
  expect((await patch([...chosen, group[500].id])).status).toBe(400);
  expect((await patch([...chosen, chosen[0]])).status).toBe(400);
  expect((await patch([])).status).toBe(400);
  expect((await patch(chosen, '  ')).status).toBe(400);
  expect((await patch(chosen, '가'.repeat(1001))).status).toBe(400);
  expect(
    (await patch(chosen, '후보', [...people, crypto.randomUUID()])).status,
  ).toBe(409);
  expect(
    (await read()).every((p) => p.stage === '서류' && p.revision === 0),
  ).toBe(true);
  expect(await history()).toEqual([]);

  expect(await (await patch(chosen)).json()).toEqual({ moved: 500 });
  expect((await patch(chosen)).status).toBe(409);
  const recipients = new Set(chosen);
  const moved = new Set(people);
  const actual = new Map((await read()).map((p) => [p.id, p]));
  for (const p of group) {
    expect(actual.get(p.id)).toMatchObject({
      stage: moved.has(p.id) ? 'AI 평가' : '서류',
      revision: moved.has(p.id) ? 1 : 0,
      memo: recipients.has(p.id)
        ? [p.memo, '서류전형 우수자'].filter(Boolean).join('\n')
        : p.memo,
    });
  }
  const events = await history();
  expect(events).toHaveLength(600);
  expect(
    new Set(events.filter((e) => e.message === '메모 추가').map((e) => e.id)),
  ).toEqual(recipients);
  expect(
    new Set(
      events.filter((e) => e.message === '서류 → AI 평가').map((e) => e.id),
    ),
  ).toEqual(moved);
});

test('이동자와 서류 잔류자의 메모를 분리하고 각 그룹에서 이미 있는 줄은 건너뛴다', async () => {
  const id = (
    await (
      await send(root, {
        type: 'open',
        title: '서류 잔류',
        description: '',
        examId: null,
      })
    ).json()
  ).id as string;
  const rows = await db
    .insert(applications)
    .values(
      ['우수자\n기존', '기존', '기존\r\n 재검토 ', '재검토 필요', '기타'].map(
        (memo, i) => ({
          jobId: id,
          name: '신입' + i,
          memo,
          stage: i === 4 ? '면접' : '서류',
        }),
      ),
    )
    .returning({ id: applications.id });
  const [first, second, third, fourth, outside] = rows.map((p) => p.id);
  const patch = (personIds: string[]) =>
    send(
      url.replace(jobId, id),
      {
        from: '서류',
        to: 'AI 평가',
        personIds: [first, second],
        memo: { personIds: [first, second], text: '우수자\n우수자' },
        remainingMemo: { personIds, text: '재검토' },
      },
      owner,
      'PATCH',
    );
  const read = () =>
    db
      .select({
        id: applications.id,
        stage: applications.stage,
        revision: applications.revision,
        memo: applications.memo,
      })
      .from(applications)
      .where(eq(applications.jobId, id));
  const before = await read();
  expect((await patch([second, third])).status).toBe(400);
  expect((await patch([third, third])).status).toBe(400);
  expect((await patch([third, outside])).status).toBe(409);
  expect(new Set(await read())).toEqual(new Set(before));
  expect(await (await patch([third, fourth])).json()).toEqual({ moved: 2 });
  const after = new Map((await read()).map((p) => [p.id, p]));
  expect(after.get(first)).toMatchObject({
    stage: 'AI 평가',
    revision: 1,
    memo: '우수자\n기존',
  });
  expect(after.get(second)).toMatchObject({
    stage: 'AI 평가',
    revision: 1,
    memo: '기존\n우수자',
  });
  expect(after.get(third)).toMatchObject({
    stage: '서류',
    revision: 0,
    memo: '기존\r\n 재검토 ',
  });
  expect(after.get(fourth)).toMatchObject({
    stage: '서류',
    revision: 1,
    memo: '재검토 필요\n재검토',
  });
  expect(after.get(outside)).toMatchObject({
    stage: '면접',
    revision: 0,
    memo: '기타',
  });
  const log = await db
    .select({ id: hiringEvents.personId, message: hiringEvents.message })
    .from(hiringEvents)
    .where(
      inArray(
        hiringEvents.personId,
        rows.map((p) => p.id),
      ),
    );
  expect(log).toHaveLength(4);
  expect(
    log
      .filter((e) => e.message === '메모 추가')
      .map((e) => e.id)
      .sort(),
  ).toEqual([second, fourth].sort());
});

test('서류 1280명을 면접 30명, AI 평가 70명과 잔류 1180명으로 원자적으로 나눈다', async () => {
  const { id } = (await (
    await send(root, {
      type: 'open',
      title: '분리 이동',
      description: '',
      examId: null,
    })
  ).json()) as { id: string };
  const path = url.replace(jobId, id);
  const group = await db
    .insert(applications)
    .values(
      Array.from({ length: 1280 }, (_, i) => ({
        jobId: id,
        stage: '서류',
        name: '지원자' + i,
        screeningScore: 100 - Math.floor(i / 16),
      })),
    )
    .returning({ id: applications.id, revision: applications.revision });
  const input = {
    from: '서류',
    to: '면접 및 AI 평가',
    interview: group.slice(0, 30),
    assessment: group.slice(30, 100),
    remaining: group.slice(100),
  };
  const patch = (changes: object = {}, cookie = owner) =>
    send(path, { ...input, ...changes }, cookie, 'PATCH');
  const read = () =>
    db
      .select({
        id: applications.id,
        revision: applications.revision,
        stage: applications.stage,
        invite: applications.inviteId,
      })
      .from(applications)
      .where(eq(applications.jobId, id));
  const history = () =>
    db
      .select({
        personId: hiringEvents.personId,
        message: hiringEvents.message,
      })
      .from(hiringEvents)
      .where(
        inArray(
          hiringEvents.personId,
          group.map((p) => p.id),
        ),
      );
  expect((await patch({}, other)).status).toBe(404);
  expect((await patch({ interview: [] })).status).toBe(400);
  expect((await patch({ assessment: [] })).status).toBe(400);
  expect((await patch({ assessment: [group[0]] })).status).toBe(400);
  expect((await patch({ remaining: group.slice(101) })).status).toBe(409);
  expect(
    (
      await patch({
        remaining: [
          ...group.slice(101),
          { id: crypto.randomUUID(), revision: 0 },
        ],
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await patch({
        remaining: [...group.slice(101), { ...group[100], revision: 1 }],
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await patch({
        assessment: [...group.slice(31, 100), { ...group[30], revision: 1 }],
      })
    ).status,
  ).toBe(409);
  expect(
    (await read()).every((p) => p.stage === '서류' && p.revision === 0),
  ).toBe(true);
  expect(await history()).toEqual([]);
  const response = await patch({}, reviewer);
  expect(await response.json()).toEqual({ moved: 100 });
  expect((await patch()).status).toBe(409);
  const targets = new Map([
    ...input.interview.map((p) => [p.id, '면접'] as const),
    ...input.assessment.map((p) => [p.id, 'AI 평가'] as const),
  ]);
  const after = await read();
  expect(after).toHaveLength(1280);
  for (const row of after) {
    expect(row.stage).toBe(targets.get(row.id) ?? '서류');
    expect(row.revision).toBe(targets.has(row.id) ? 1 : 0);
    expect(row.invite).toBeNull();
  }
  const events = await history();
  expect(events).toHaveLength(100);
  expect(new Map(events.map((e) => [e.personId, e.message]))).toEqual(
    new Map(
      [...targets].map(([personId, stage]) => [personId, '서류 → ' + stage]),
    ),
  );
  expect(
    await db
      .select({ id: hiringEntries.personId })
      .from(hiringEntries)
      .where(
        inArray(
          hiringEntries.personId,
          group.map((p) => p.id),
        ),
      ),
  ).toEqual([]);
});
