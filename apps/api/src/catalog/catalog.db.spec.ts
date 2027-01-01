import { practiceMaterials } from '@project-c/contracts';
import { problems } from '@project-c/database';
import { stagePracticeMaterials } from './practice-materials.js';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ATTACHMENT_LIMIT,
  UPLOAD_PART_SIZE,
  uploadTicket,
  problemContentSchema,
  workspaceCreated,
  workspaceConsentVersion,
  workspaceStatus,
  workspaceManifest,
  publicProblem,
  publicCatalog,
  publicationStatus,
  createdSchema,
  publishedReviews,
} from '@project-c/contracts';
import {
  type Database,
  identityUsers,
  problemVersions as v,
  problemFiles as f,
  workspaces as w,
  problemPublicationActions,
} from '@project-c/database';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { z } from 'zod';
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
import { WorkspaceConfig } from '../workspaces/workspace-config.js';
import { WorkspaceModule } from '../workspaces/workspace.module.js';
import { WorkspaceStorage } from '../workspaces/workspace-storage.js';
import { WorkspaceWorker } from '../workspaces/workspace-worker.js';
import { hash } from '../workspaces/workspace-policy.js';
import { CatalogModule } from './catalog.module.js';
import { PublicationWorker } from './publication-worker.js';
import { staffReply } from './attempt-version.js';

let app: INestApplication;
let tables: SeparateTables;
let db: Database;
let base: string;
let author: Member, admin: Member, other: Member;
let worker: PublicationWorker;
let storage: WorkspaceStorage;

// CI에서는 S3 네트워크 호출만 메모리로 바꾼다. 선택적으로 로컬 RustFS에도 같은 HTTP 검증을 실행한다.
function localStorage() {
  const store = new WorkspaceStorage(new WorkspaceConfig());
  if (
    process.env.CATALOG_TEST_BUCKET === 'sphinx-catalog-test' &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.AWS_ENDPOINT_URL_S3 ?? '')
  )
    return store;
  const bytes = new Map<string, Buffer>();
  vi.spyOn(store, 'objectStream').mockImplementation(async (key) =>
    Readable.from([await store.get(key)]),
  );
  vi.spyOn(store, 'putParts').mockImplementation(
    async (key, parts, size, sha) => {
      const chunks = [];
      for await (const part of parts) chunks.push(part);
      await store.put(key, Buffer.concat(chunks));
      await store.verify(key, sha, size);
    },
  );
  vi.spyOn(store, 'copyAttachment').mockImplementation(
    async (source, target, sha, size) => {
      await store.verify(source, sha, size);
      await store.put(target, await store.get(source));
    },
  );
  vi.spyOn(store, 'put').mockImplementation(async (key, value) => {
    bytes.set(key, Buffer.from(value));
  });
  vi.spyOn(store, 'get').mockImplementation(async (key) => {
    const data = bytes.get(key);
    if (!data) throw new Error('missing');
    return Buffer.from(data);
  });
  vi.spyOn(store, 'verify').mockImplementation(async (key, digest, size) => {
    const data = await store.get(key);
    if (hash(data) !== digest || data.length !== size)
      throw new Error('checksum');
  });
  vi.spyOn(store, 'clearParts').mockImplementation(async (id, total) => {
    for (let i = 0; i < total; i++)
      bytes.delete('problem-intake/' + id + '/parts/' + i);
  });
  return store;
}

beforeAll(async () => {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const config = {
    PROBLEM_CATALOG_ENABLED: 'true',
    WORKSPACES_ENABLED: 'true',
    WORKSPACE_WEB_ORIGIN: 'https://practice.example.test',
    WORKSPACE_SIGNING_KEY: privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    WORKSPACE_PRIVATE_BUCKET: 'sphinx-catalog-test',
    WORKSPACE_CLUSTER: 'local-test',
    WORKSPACE_DEFINITION: 'local-test:1',
    WORKSPACE_PUBLIC_SUBNET: 'subnet-1234',
    WORKSPACE_TASK_SG: 'sg-1234',
    WORKSPACE_PROBLEMS: '{}',
  };
  for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
  vi.stubEnv('WORKSPACE_REDIS_URL', undefined);
  vi.stubEnv('WORKSPACE_MAX_ACTIVE', undefined);
  tables = await createSeparateTables();
  db = tables.db;
  storage = localStorage();
  vi.spyOn(
    PublicationWorker.prototype,
    'onApplicationBootstrap',
  ).mockImplementation(() => undefined);
  const module = await Test.createTestingModule({
    imports: [AppModule, WorkspaceModule, CatalogModule],
  })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .overrideProvider(WorkspaceStorage)
    .useValue(storage)
    .overrideProvider(WorkspaceWorker)
    .useValue({})
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()) + '/api';
  worker = app.get(PublicationWorker);
  [author, admin, other] = await Promise.all([
    createMember(db),
    createMember(db),
    createMember(db),
  ]);
  await db
    .update(identityUsers)
    .set({ role: 'admin' })
    .where(eq(identityUsers.id, admin.id));
}, 60000);
afterAll(async () => {
  await app?.close();
  await tables?.drop();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
}, 30000);

async function request(
  user: Member | null,
  path: string,
  code: number,
  body?: unknown,
) {
  const binary = Buffer.isBuffer(body);
  const response = await fetch(base + path, {
    method: body === undefined ? 'GET' : binary ? 'PUT' : 'POST',
    headers: {
      cookie: user?.cookie ?? '',
      'content-type': binary ? 'application/octet-stream' : 'application/json',
      'idempotency-key': randomUUID(),
    },
    body: binary
      ? new Uint8Array(body)
      : body === undefined
        ? undefined
        : JSON.stringify(body),
  });
  if (response.status !== code)
    throw new Error(
      path +
        ' expected ' +
        code +
        ' got ' +
        response.status +
        ' ' +
        (await response.text()).slice(0, 360),
    );
  return response;
}

async function reserve(path: string, data: Buffer, scope = 'starter') {
  const response = await request(author, '/problem-uploads', 201, {
    path,
    scope,
    size: data.length,
    sha256: hash(data),
  });
  return uploadTicket.parse(await response.json()).uploadId;
}
async function upload(path: string, scope: string, content: string) {
  const data = Buffer.from(content);
  const uploadId = await reserve(path, data, scope);
  await request(author, '/problem-uploads/' + uploadId + '/parts/0', 204, data);
  await request(author, '/problem-uploads/' + uploadId + '/complete', 200, {});
  return { path, uploadId, size: data.length, description: '자료' };
}

test('소유자와 크기, 업로드 중단, 누락, 해시 불일치, 완료 후 덮어쓰기를 검사한다', async () => {
  const data = Buffer.alloc(UPLOAD_PART_SIZE + 1, 65);
  const id = await reserve('data/input.csv', data);
  const url = '/problem-uploads/' + id;
  await request(null, '/problem-uploads', 401, {});
  await request(other, url + '/parts/0', 404, data.subarray(0, -1));
  await request(other, url + '/complete', 404, {});
  await request(author, url + '/parts/1', 400, Buffer.from(''));
  await request(author, url + '/parts/0', 204, data.subarray(0, -1));
  await request(author, url + '/complete', 400, {});
  await request(author, url + '/parts/1', 204, Buffer.from('B'));
  await request(author, url + '/complete', 400, {});
  await request(author, url + '/parts/1', 204, Buffer.from('A'));
  await request(author, url + '/complete', 200, {});
  await request(author, url + '/complete', 200, {});
  await request(author, url + '/parts/1', 409, Buffer.from('B'));
  await request(author, '/problem-uploads', 400, {
    size: ATTACHMENT_LIMIT + 1,
    path: 'x.js',
    scope: 'starter',
    sha256: hash(data),
  });
}, 60000);

test('승인부터 개인 실습, 구판 재접속, 버전별 리뷰와 공개판 변경까지', async () => {
  const starter = await upload(
    'data/routes.csv',
    'starter',
    'origin,destination\nA,B\n',
  );
  const hidden = await upload('hidden/private.csv', 'hidden', 'private-marker');
  const correct = await upload('examples/correct/a.py', 'hidden', 'print(42)');
  const wrong = await upload('examples/wrong/a.py', 'hidden', 'print(0)');
  const draft = problemContentSchema.parse({
    title: '노선 검토',
    client: '교통과',
    scene: '정류장 후보를 검토 중입니다.',
    request: '버스 정류장 배치안을 제출하세요.',
    timeLimitMinutes: 180,
    difficulty: '보통',
    conditions: [{ id: 1, topic: '요금', answer: '비공개 규칙 1판' }],
    starterFiles: [starter],
    hiddenFiles: [
      { ...hidden, kind: 'data' },
      { ...correct, kind: 'correct' },
      { ...wrong, kind: 'wrong' },
    ],
  });
  const authored = '/authored-problems';
  const catalog = '/practice-problems';
  await request(other, authored, 400, draft);
  await request(author, authored, 400, { ...draft, starterFiles: [hidden] });
  await request(author, authored, 400, {
    ...draft,
    starterFiles: [starter, starter],
  });
  await request(author, authored, 400, {
    ...draft,
    starterFiles: [{ ...starter, path: 'data/different.csv' }],
  });
  const first = createdSchema.parse(
    await (await request(author, authored, 201, draft)).json(),
  ).id;
  const problemId = 'member-' + first;
  const item = catalog + '/' + problemId;
  const pub = (id: string) => '/publications/' + id;
  const inspect = async (id: string) =>
    publicationStatus.parse(
      await (await request(admin, pub(id) + '/admin', 200)).json(),
    ).publication;
  const detail = async () =>
    publicProblem.parse(await (await request(null, item, 200)).json());
  const list = async () =>
    publicCatalog.parse(await (await request(null, catalog, 200)).json())
      .problems;

  async function approve(id: string, content: typeof draft) {
    await request(author, authored + '/' + id + '/request', 204, content);
    const { requestedAt } = z
      .object({ requestedAt: z.iso.datetime() })
      .parse(await (await request(admin, '/admin/problems/' + id, 200)).json());
    const endpoint = '/admin/problems/' + id + '/approve';
    await request(other, endpoint, 404, { requestedAt });
    await Promise.all([
      request(admin, endpoint, 204, { requestedAt }),
      request(admin, endpoint, 204, { requestedAt }),
    ]);
    expect((await inspect(id))?.state).toBe('PREPARING');
  }

  await request(author, authored + '/' + first + '/request', 400, {
    ...draft,
    starterFiles: [{ path: starter.path, description: '미완료' }],
  });
  await approve(first, draft);
  expect(await list()).toHaveLength(0);
  await request(null, item, 404);
  await request(other, pub(first) + '/admin', 404);
  const fileUrl = pub(first) + '/files/' + hidden.uploadId;
  await request(other, fileUrl, 404);
  expect(await (await request(admin, fileUrl, 200)).text()).toBe(
    'private-marker',
  );
  await Promise.all([worker.publishNext(), worker.publishNext()]);
  const one = await detail();
  expect(one).toMatchObject({
    number: 1,
    timeLimitMinutes: 180,
    workspace: true,
    ratingCount: 0,
    averageRating: null,
  });
  expect(await list()).toHaveLength(1);
  const raw = await (await request(null, item, 200)).text();
  expect(raw).not.toMatch(
    /private-marker|private.csv|비공개 규칙|요금|problem-grading|uploadId|objectKey|materialsKey|sha256/,
  );
  const rows = await db.select().from(f).where(eq(f.versionId, one.versionId));
  expect(
    rows.filter((r) => r.objectKey.startsWith('problem-grading/')),
  ).toHaveLength(3);

  const attempts = '/v1/attempts';
  const consent = {
    required: true,
    training: false,
    version: workspaceConsentVersion,
  };
  async function agreed() {
    const member = await createMember(db);
    await request(member, attempts + '/consent', 200, consent);
    return member;
  }
  const [a, b, c] = await Promise.all([agreed(), agreed(), agreed()]);
  const start = async (user: Member, problemVersionId: string) =>
    workspaceCreated.parse(
      await (
        await request(user, attempts, 202, { problemId, problemVersionId })
      ).json(),
    ).attemptId;
  const [attempt, second, repeat] = await Promise.all([
    start(a, one.versionId),
    start(b, one.versionId),
    start(a, one.versionId),
  ]);
  expect(repeat).toBe(attempt);
  expect(attempt).not.toBe(second);
  await request(b, attempts + '/' + attempt, 403);
  const [pinned] = await db.select().from(w).where(eq(w.id, attempt));
  expect(pinned).toMatchObject({
    problemVersionId: one.versionId,
    durationSeconds: 10800,
  });
  const manifest = workspaceManifest.parse(
    await storage.manifest(pinned.materialsKey),
  );
  expect(manifest.files.map((x) => x.path).sort()).toEqual([
    'PROBLEM.md',
    starter.path,
  ]);
  const statement = rows.find((r) => r.path === 'PROBLEM.md');
  const md = (await storage.get(statement?.objectKey ?? 'missing')).toString();
  expect(md).toContain(draft.scene);
  expect(md).not.toMatch(/비공개 규칙|hidden|요금/);

  await request(other, pub(first) + '/revision', 404, {});
  const revise = async () =>
    createdSchema.parse(
      await (await request(author, pub(first) + '/revision', 201, {})).json(),
    ).id;
  const next = await revise();
  expect(await revise()).toBe(next);
  const updated = problemContentSchema.parse({
    ...draft,
    request: '신규 요청문',
    timeLimitMinutes: 90,
    conditions: [
      { id: 1, topic: '요금', answer: '두 번째 답변', person: 'fare' },
    ],
    staff: [
      { id: 'route', name: '김노선', team: '노선팀', role: '정류장' },
      { id: 'fare', name: '이요금', team: '요금팀', role: '요금' },
    ],
  });
  await approve(next, updated);
  const source = await storage.get(
    'problem-intake/' + starter.uploadId + '/file',
  );
  await storage.put(
    'problem-intake/' + starter.uploadId + '/file',
    Buffer.from('corrupt'),
  );
  await worker.publishNext();
  expect((await inspect(next))?.failure).toContain(starter.path);
  expect((await detail()).number).toBe(1);
  await storage.put('problem-intake/' + starter.uploadId + '/file', source);
  await request(other, pub(next) + '/retry', 404, {});
  await request(admin, pub(next) + '/retry', 202, {});
  await worker.publishNext();
  const two = await detail();
  expect(two).toMatchObject({ number: 2, timeLimitMinutes: 90 });
  expect(
    (await db.select().from(v).where(eq(v.problemId, problemId))).length,
  ).toBe(2);
  expect(await list()).toHaveLength(1);
  expect(await start(a, two.versionId)).toBe(attempt);
  const old = workspaceStatus.parse(
    await (await request(a, attempts + '/' + attempt, 200)).json(),
  );
  expect(old.pinnedProblem).toBeUndefined();
  expect(old.problemVersionId).toBe(one.versionId);
  await db.update(w).set({ startedAt: new Date() }).where(eq(w.id, attempt));
  const revealed = workspaceStatus.parse(
    await (await request(a, attempts + '/' + attempt, 200)).json(),
  );
  expect(revealed.pinnedProblem).toMatchObject({
    number: 1,
    request: draft.request,
  });
  const conflict = await request(c, attempts, 409, {
    problemId,
    problemVersionId: one.versionId,
  });
  expect(await conflict.json()).toMatchObject({ code: 'VERSION_CHANGED' });
  const third = await start(c, two.versionId);
  const [newer] = await db.select().from(w).where(eq(w.id, third));
  expect(newer.materialsKey).not.toEqual(pinned.materialsKey);
  expect(newer.durationSeconds).toBe(5400);
  expect(await staffReply(db, pinned, '요금은요?')).toBe('비공개 규칙 1판');
  // 담당자가 여럿인 판에서는 아는 사람만 답하고, 조건은 공개 정보에 싣지 않는다.
  expect(await staffReply(db, newer, '요금은요?', 'fare')).toBe('두 번째 답변');
  expect(await staffReply(db, newer, '요금은요?', 'route')).toContain(
    '요금팀 이요금',
  );
  await db.update(w).set({ startedAt: new Date() }).where(eq(w.id, third));
  const opened = await (await request(c, attempts + '/' + third, 200)).text();
  expect(
    workspaceStatus
      .parse(JSON.parse(opened))
      .pinnedProblem?.staff?.map(({ id }) => id),
  ).toEqual(['route', 'fare']);
  expect(opened).not.toContain('두 번째 답변');
  await request(null, item + '/versions/' + one.versionId, 200);

  const reviews = item + '/reviews';
  const rating = { stars: 5, review: '도움이 됐어요.' };
  await request(a, reviews + '/' + attempt, 404, rating);
  await db
    .update(w)
    .set({
      state: 'SUBMITTED',
      endedAt: new Date(),
      submissionId: randomUUID(),
    })
    .where(eq(w.id, attempt));
  await request(b, reviews + '/' + attempt, 404, rating);
  await request(a, reviews + '/' + attempt, 201, rating);
  await request(a, reviews + '/' + attempt, 409, rating);
  expect(await detail()).toMatchObject({ averageRating: null, ratingCount: 0 });
  const scores = publishedReviews.parse(
    await (await request(null, reviews, 200)).json(),
  );
  expect(scores.versions).toMatchObject([
    { number: 2, current: true, ratingCount: 0 },
    { number: 1, current: false, ratingCount: 1, averageRating: 5 },
  ]);
  await request(admin, pub(first) + '/restore', 409, { currentNumber: 3 });
  await request(admin, pub(first) + '/restore', 200, { currentNumber: 2 });
  expect(await detail()).toMatchObject({
    number: 1,
    averageRating: 5,
    ratingCount: 1,
  });
  expect(
    (await db.select().from(problemPublicationActions))
      .map((r) => r.action)
      .sort(),
  ).toEqual(['restore', 'retry']);
  // 실패한 3판을 뒤늦게 재시도하더라도 4판으로 들어온 신규 응시를 되돌리면 안 된다.
  const late = await revise();
  await approve(late, { ...draft, title: '이전 변경안' });
  const staging = 'problem-intake/' + starter.uploadId + '/file';
  await storage.put(staging, Buffer.from('corrupt'));
  await worker.publishNext();
  expect((await inspect(late))?.state).toBe('FAILED');
  await storage.put(staging, source);
  const latest = await revise();
  await approve(latest, { ...draft, title: '승인한 최신안' });
  await worker.publishNext();
  const current = await detail();
  expect(current.number).toBe(4);
  await request(admin, pub(late) + '/retry', 202, {});
  await worker.publishNext();
  expect(await inspect(late)).toMatchObject({
    state: 'PUBLISHED',
    current: false,
    currentNumber: 4,
  });
  expect((await detail()).versionId).toBe(current.versionId);
  expect(
    (await storage.get(statement?.objectKey ?? 'missing')).toString(),
  ).toBe(md);
}, 90000);

test('이관된 과제는 이미지 검증을 마친 판에서만 응시하고 응시별 결과물과 리뷰를 보관한다', async () => {
  const { id, brief } = practiceMaterials[0];
  await db.insert(problems).values({ id, source: '기업 공개 과제' });
  const [one] = await db
    .insert(v)
    .values({
      problemId: id,
      number: 1,
      title: brief.title,
      job: brief.job,
      client: brief.client,
      request: brief.request,
      sourceUrl: brief.sourceUrl,
      rights: 'unverified',
      rightsBasis: '이관',
      checkedAt: new Date(),
      audience: '디자이너용',
      state: 'PUBLISHED',
      durationSeconds: 3600,
      details: { statement: 'private-marker' },
      publishedAt: new Date(),
    })
    .returning();
  await db
    .update(problems)
    .set({ currentVersionId: one.id, listed: true })
    .where(eq(problems.id, id));
  const detail = async () =>
    publicProblem.parse(
      await (await request(null, '/practice-problems/' + id, 200)).json(),
    );
  await Promise.all([stagePracticeMaterials(db), stagePracticeMaterials(db)]);
  expect((await detail()).workspace).toBe(false);
  await db
    .update(v)
    .set({ state: 'FAILED' })
    .where(and(eq(v.problemId, id), eq(v.state, 'PREPARING')));
  vi.stubEnv('WORKSPACE_ENVIRONMENT', 'dev');
  await worker.publishNext();
  const active = await detail();
  expect(active).toMatchObject({ number: 2, workspace: true });
  expect(active.sections).toHaveLength(brief.sections.length);
  await stagePracticeMaterials(db);
  expect(await db.select().from(v).where(eq(v.problemId, id))).toHaveLength(2);
  const member = await createMember(db);
  const attempts = '/v1/attempts';
  await request(member, attempts + '/consent', 200, {
    version: workspaceConsentVersion,
    required: true,
    training: false,
  });
  const { attemptId } = workspaceCreated.parse(
    await (
      await request(member, attempts, 202, {
        problemId: id,
        problemVersionId: active.versionId,
      })
    ).json(),
  );
  const [attempt] = await db.select().from(w).where(eq(w.id, attemptId));
  expect(attempt.materialsKey).toMatch(
    /^bundle:toss-scheduling\/v2\/[a-f0-9]{64}$/,
  );
  await expect(
    storage.restore({ ...attempt, problemId: 'other' }),
  ).rejects.toThrow();
  const manifest = await storage.restore(attempt);
  expect(manifest.files.map((f) => f.path)).toEqual(['PROBLEM.md']);
  const md = (
    await storage.get(
      'workspaces/' + attemptId + '/backup/objects/' + manifest.files[0].sha256,
    )
  ).toString();
  expect(md).not.toContain('private-marker');
  for (const section of brief.sections)
    for (const item of section.items) expect(md).toContain(item);
  const submissionId = randomUUID();
  const root = 'workspaces/' + attemptId + '/submissions/' + submissionId + '/';
  await storage.put(
    root + 'manifest.json',
    Buffer.from(JSON.stringify(manifest)),
  );
  await db
    .update(w)
    .set({
      startedAt: new Date(),
      state: 'SUBMITTED',
      submissionId,
      submissionRef: root + 'manifest.json',
      endedAt: new Date(),
    })
    .where(eq(w.id, attemptId));
  const path = attempts + '/' + attemptId + '/analysis/written';
  expect(await (await request(member, path, 200)).json()).toEqual({
    state: 'written',
    materialNumber: 2,
  });
  await request(member, path, 400, { answer: '우회' });
  const design = {
    answers: ['외근 시간', '후보 선택', '참석 가능성'],
    url: 'https://www.figma.com/design/test',
  };
  await request(member, path, 400, {
    design: { ...design, answers: ['하나'] },
  });
  await request(member, path, 400, {
    design: { ...design, url: 'https://x.drive.google.com./foo' },
  });
  const real = globalThis.fetch;
  const calls: string[] = [];
  vi.stubEnv('RAON_API_KEY', 'test');
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const mock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url, init) => {
      if (!String(url).startsWith('https://raon-api.')) return real(url, init);
      calls.push(String(init?.body));
      const grade = {
        scores: { 기술: 70, 의도: 75, 인지: 80 },
        feedback: { 기술: '가시성', 의도: '근거', 인지: '외근' },
        summary: '설명',
        next: '흐름',
      };
      return new Response(
        'data: ' +
          JSON.stringify({
            choices: [
              {
                delta: { content: JSON.stringify(grade) },
                finish_reason: 'stop',
              },
            ],
          }) +
          '\n\ndata: [DONE]\n',
      );
    });
  try {
    await request(member, path, 200, { design });
    expect(await (await request(member, path, 200)).json()).toMatchObject({
      state: 'complete',
      design,
    });
    expect(calls[0]).toContain('외근 시간');
    expect(calls[0]).not.toContain(design.url);
    await request(other, path, 403);
    const replay = await (
      await request(
        member,
        attempts + '/' + attemptId + '/analysis/replay',
        200,
      )
    ).json();
    expect(replay.question).toContain('어떻게 해결했나요');
  } finally {
    mock.mockRestore();
  }
}, 30000);

test('기존 기업 과제는 확인한 공개 편집본만 새 판으로 열고 각 응시의 지문을 복원한다', async () => {
  const additions = practiceMaterials.filter(({ kind }) => kind !== 'design');
  expect(additions).toHaveLength(9);
  const previous = new Map<string, string>();
  for (const { id, brief } of additions) {
    await db.insert(problems).values({ id, source: '기업 공개 과제' });
    const [old] = await db
      .insert(v)
      .values({
        problemId: id,
        number: 1,
        title: brief.title,
        job: brief.job,
        client: brief.client,
        request: brief.request,
        sourceUrl: brief.sourceUrl,
        rights: 'unverified',
        rightsBasis: '이관',
        checkedAt: new Date(),
        audience: '개발자용',
        state: 'PUBLISHED',
        durationSeconds: 3600,
        details: { statement: 'private-marker' },
        publishedAt: new Date(),
      })
      .returning();
    previous.set(id, old.id);
    await db
      .update(problems)
      .set({ currentVersionId: old.id, listed: true })
      .where(eq(problems.id, id));
  }
  // 순차 배포 중 새 이미지에만 있는 편집본이 먼저 등록돼도 기존 작업자는 건너뛴다.
  const first = additions[0];
  const [future] = await db
    .insert(v)
    .values({
      problemId: first.id,
      number: first.number + 1,
      title: first.brief.title,
      client: first.brief.client,
      job: first.brief.job,
      request: first.brief.request,
      rights: 'unverified',
      rightsBasis: '이관',
      checkedAt: new Date(),
      audience: '개발자용',
      state: 'PREPARING',
      durationSeconds: 3600,
      details: { origin: 'sphinx-brief' },
      createdAt: new Date(Date.now() - 60000),
    })
    .returning();
  await Promise.all([stagePracticeMaterials(db), stagePracticeMaterials(db)]);
  for (const { id } of additions) {
    const current = publicProblem.parse(
      await (await request(null, '/practice-problems/' + id, 200)).json(),
    );
    expect(current.versionId).toBe(previous.get(id));
    expect(current.workspace).toBe(false);
  }
  for (let i = 0; i < additions.length; i++) await worker.publishNext();
  const [untouched] = await db.delete(v).where(eq(v.id, future.id)).returning();
  expect(untouched).toMatchObject({
    state: 'PREPARING',
    lease: null,
    failure: null,
  });
  await stagePracticeMaterials(db);
  for (const { id, brief } of additions) {
    const current = publicProblem.parse(
      await (await request(null, '/practice-problems/' + id, 200)).json(),
    );
    expect(current).toMatchObject({ number: 2, workspace: true });
    expect(current.versionId).not.toBe(previous.get(id));
    expect(current.sections).toHaveLength(brief.sections.length);
    expect(current.submissionLinks).toEqual(brief.submissionLinks);
    expect(current.acceptFiles).toBe(brief.acceptFiles);
    expect(current.deliverables).toEqual(brief.deliverables);
    expect(JSON.stringify(current)).not.toContain('private-marker');
    expect(await db.select().from(v).where(eq(v.problemId, id))).toHaveLength(
      2,
    );
    const member = await createMember(db);
    await request(member, '/v1/attempts/consent', 200, {
      version: workspaceConsentVersion,
      required: true,
      training: false,
    });
    const { attemptId } = workspaceCreated.parse(
      await (
        await request(member, '/v1/attempts', 202, {
          problemId: id,
          problemVersionId: current.versionId,
        })
      ).json(),
    );
    const [attempt] = await db.select().from(w).where(eq(w.id, attemptId));
    expect(attempt.materialsKey).toMatch(
      new RegExp('^bundle:' + id + '/v2/[a-f0-9]{64}$'),
    );
    const manifest = await storage.restore(attempt);
    expect(manifest.files.map((f) => f.path)).toEqual(['PROBLEM.md']);
    const text = (
      await storage.get(
        'workspaces/' +
          attemptId +
          '/backup/objects/' +
          manifest.files[0].sha256,
      )
    ).toString();
    expect(text).not.toContain('private-marker');
    expect(text).toContain(brief.request);
    for (const section of brief.sections) {
      if (section.intro) expect(text).toContain(section.intro);
      for (const item of section.items) expect(text).toContain(item);
    }
  }
}, 60000);
