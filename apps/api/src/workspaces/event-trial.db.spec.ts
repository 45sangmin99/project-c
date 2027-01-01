import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  trialInfo,
  workspaceConsentVersion,
  workspaceStatus,
  workspaceTicket,
} from '@project-c/contracts';
import {
  problems,
  problemVersions,
  workspaceGuests,
  workspaces as w,
  workspaceTasks,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { configureApp } from '../configure-app.js';
import { DATABASE, DatabaseModule } from '../database/database.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../proctoring/separate-tables.fixture.js';
import { EventAnalysis } from './event-analysis.js';
import { GuestService } from './guest.service.js';
import { GatewayLink } from './gateway-link.js';
import { fixture } from './pod.fixture.js';
import { WorkspaceModule } from './workspace.module.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { ownerOf, WorkspaceStore } from './workspace-store.js';
import { WorkspaceWorker } from './workspace-worker.js';

const origin = 'https://trial.example.test';
const problemId = 'trial-case';
const problemVersionId = randomUUID();
const create = {
  problemId,
  problemVersionId,
  consent: {
    version: workspaceConsentVersion,
    required: true,
    training: false,
  },
};
const model = { provider: 'pi', model: 'raon-1-mini' };
let app: INestApplication;
let base: string;
let tables: SeparateTables;

beforeEach(async () => {
  fixture('api');
  const image = 'example.test/verified@sha256:' + '1'.repeat(64);
  for (const [name, value] of Object.entries({
    WORKSPACE_WEB_ORIGIN: origin,
    PROBLEM_CATALOG_ENABLED: 'true',
    GUEST_TRIAL_ENABLED: 'true',
    WORKSPACE_TRIAL_STORAGE_READY: 'true',
    GUEST_TRIAL_VERSIONS: problemVersionId,
    GUEST_TRIAL_MAX_CONCURRENT: '3',
    GUEST_TRIAL_DAILY_LIMIT: '5',
    GUEST_TRIAL_VERIFIED_RUNTIME: JSON.stringify({
      isolated: true,
      runner: image,
      gateway: image,
      sidecar: image,
    }),
    WORKSPACE_RAON_OPT_OUT_CONFIRMED: 'true',
    RAON_API_KEY: 'local-test-only',
  }))
    vi.stubEnv(name, value);
  tables = await createSeparateTables();
  const { db } = tables;
  // 격리된 테스트 스키마는 기본적으로 외래 키를 복사하지 않는다.
  await db.execute(
    sql`alter table workspaces add foreign key (guest_id) references workspace_guests(id) on delete cascade`,
  );
  await db.insert(problems).values({
    id: problemId,
    source: 'test',
    listed: true,
    currentVersionId: problemVersionId,
  });
  await db.insert(problemVersions).values({
    id: problemVersionId,
    problemId,
    number: 1,
    state: 'PUBLISHED',
    title: '공개 과제',
    client: '의뢰인',
    job: '개발',
    audience: '개발자',
    request: '파일 만들기',
    durationSeconds: 60,
    details: {},
    rights: 'serve',
    rightsBasis: 'test',
    checkedAt: new Date(),
    publishedAt: new Date(),
    materialsKey: `practice-materials/${problemId}/v1/manifest.json`,
  });
  const module = await Test.createTestingModule({
    imports: [DatabaseModule, IdentityModule, WorkspaceModule],
  })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(WorkspaceWorker)
    .useValue({})
    .overrideProvider(EventAnalysis)
    .useValue({})
    .overrideProvider(GatewayLink)
    .useValue({
      check: async () => ({
        loginReady: true,
        provider: 'pi',
        models: [model.model],
        bytes: 0,
        busy: false,
        warnings: [],
        supportsTrial: true,
      }),
      command: async () => undefined,
    })
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()) + '/api/v1/attempts';
}, 30000);

afterEach(async () => {
  await app?.close();
  await tables.drop();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function request(
  cookie: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return fetch(base + '/trial' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      cookie,
      origin,
      'content-type': 'application/json',
      'x-sphinx-trial': '1',
      'idempotency-key': randomUUID(),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function session() {
  const response = await request('', '/session', {});
  expect(response.status).toBe(200);
  const set = response.headers.get('set-cookie') ?? '';
  expect(set).toMatch(/^__Host-sphinx-trial=.*HttpOnly; Secure; SameSite=Lax/);
  return set.split(';')[0];
}
async function start(cookie: string) {
  const response = await request(cookie, '', create);
  expect(response.status).toBe(202);
  return workspaceStatus.parse(await response.json());
}

test('동의와 허용된 공개판, 같은 출처 및 전용 쿠키가 모두 있어야 체험을 시작한다', async () => {
  const cookie = await session();
  for (const response of await Promise.all([
    request('', '', create),
    request(cookie, '', create, { origin: 'https://another.example.test' }),
    request(cookie, '', create, { 'x-sphinx-trial': '' }),
    request(cookie + '; __Host-sphinx-session=member', '', create),
    request(cookie, '', { ...create, problemVersionId: randomUUID() }),
    request(cookie, '', {
      ...create,
      consent: { ...create.consent, required: false },
    }),
    request(cookie, '', {
      ...create,
      consent: { ...create.consent, training: true },
    }),
  ]))
    expect([400, 403]).toContain(response.status);
  await tables.db
    .update(problemVersions)
    .set({ rights: 'storage' })
    .where(eq(problemVersions.id, problemVersionId));
  expect((await request(cookie, '', create)).status).toBe(403);
  vi.stubEnv('GUEST_TRIAL_DAILY_LIMIT', undefined);
  expect((await request('', '/session', {})).status).toBe(403);
  expect(await tables.db.select().from(workspaceTasks)).toEqual([]);
});

test('이중 시작은 한 자리만 차지하고 다른 소유자는 제출·파일·질문·티켓을 사용할 수 없다', async () => {
  const [first, second] = await Promise.all([session(), session()]);
  const [a, b] = await Promise.all([start(first), start(first)]);
  expect(b.attemptId).toBe(a.attemptId);
  const path = '/' + a.attemptId;
  const other = await start(second);
  for (const route of [
    '',
    '/submission',
    '/activity',
    '/analysis/written',
    '/analysis/replay',
  ]) {
    expect((await request(second, path + route)).status).toBe(403);
  }
  for (const route of [
    '/submit',
    '/delete',
    '/analysis/written/chat',
    '/analysis/written',
    '/tickets',
  ]) {
    expect((await request(second, path + route, {})).status).toBe(403);
  }
  expect(
    (await fetch(base + path, { headers: { cookie: first } })).status,
  ).toBe(401);
  const taskId = randomUUID();
  await tables.db
    .update(w)
    .set({
      state: 'READY',
      taskId,
      prepareUntil: new Date(Date.now() + 60_000),
    })
    .where(eq(w.id, a.attemptId));
  await tables.db
    .update(workspaceTasks)
    .set({ taskId, ready: true, internalIp: '10.88.32.9' })
    .where(eq(workspaceTasks.attemptId, a.attemptId));
  const store = app.get(WorkspaceStore);
  const own = ownerOf((await store.find(a.attemptId))!);
  const wrong = ownerOf((await store.find(other.attemptId))!);
  const { ticket } = workspaceTicket.parse(
    await (await request(first, path + '/tickets', {})).json(),
  );
  await expect(store.consume(wrong, a.attemptId, ticket)).rejects.toThrow();
  expect((await store.consume(own, a.attemptId, ticket)).id).toBe(a.attemptId);
  await expect(store.consume(own, a.attemptId, ticket)).rejects.toThrow();
  expect(
    (await request(first, path + '/start', { ...model, provider: 'claude' }))
      .status,
  ).toBe(403);
  const running = workspaceStatus.parse(
    await (await request(first, path + '/start', model)).json(),
  );
  const started = await store.owned(own, a.attemptId);
  expect(running).toMatchObject({
    state: 'RUNNING',
    deadlineAt: new Date(started.startedAt!.getTime() + 60_000).toISOString(),
    trial: { idleAt: null },
  });
  expect(
    trialInfo.parse(await (await request(first, '/info/' + problemId)).json())
      .durationSeconds,
  ).toBe(60);
  vi.stubEnv('GUEST_TRIAL_ENABLED', 'false');
  const info = trialInfo.parse(
    await (await request(first, '/info/' + problemId)).json(),
  );
  expect(info.available).toBe(false);
  expect(info.attempts.map((attempt) => attempt.attemptId)).toEqual([
    a.attemptId,
  ]);
  expect((await request(first, '', create)).status).toBe(403);
  const submit = { stopActiveRun: false, confirmWarnings: false };
  const result = await (await request(first, path + '/submit', submit)).json();
  expect(result).toMatchObject({
    attemptId: a.attemptId,
    state: 'SUBMITTING',
    submissionId: expect.any(String),
  });
  expect(await (await request(first, path + '/submit', submit)).json()).toEqual(
    result,
  );
});

test('동시 정원과 발급 한도는 별개이며 복원에도 정원을 적용한다', async () => {
  const cookies = await Promise.all(Array.from({ length: 5 }, session));
  const [first] = await Promise.all(cookies.slice(0, 3).map(start));
  expect((await request(cookies[3], '', create)).status).toBe(409);
  const away = {
    state: 'AWAY',
    deadlineAt: new Date(Date.now() + 30_000),
    trialExpiresAt: new Date(Date.now() + 86400000),
    startedAt: new Date(),
  } as const;
  await tables.db
    .update(w)
    .set({ ...away, taskId: randomUUID() })
    .where(eq(w.id, first.attemptId));
  expect((await request(cookies[3], '', create)).status).toBe(409);
  await tables.db
    .update(w)
    .set({ taskId: null })
    .where(eq(w.id, first.attemptId));
  const fourth = await start(cookies[3]);
  const resume = () =>
    request(cookies[0], '/' + first.attemptId + '/resume', {});
  expect((await resume()).status).toBe(409);
  await tables.db.update(w).set(away).where(eq(w.id, fourth.attemptId));
  vi.stubEnv('GUEST_TRIAL_DAILY_LIMIT', '4');
  expect((await request(cookies[4], '', create)).status).toBe(429);
  vi.stubEnv('GUEST_TRIAL_ENABLED', 'false');
  expect((await resume()).status).toBe(202);
  await tables.db
    .update(w)
    .set({
      state: 'READY',
      taskId: randomUUID(),
      prepareUntil: new Date(Date.now() + 60_000),
    })
    .where(eq(w.id, first.attemptId));
  const restored = await request(
    cookies[0],
    '/' + first.attemptId + '/start',
    model,
  );
  expect(workspaceStatus.parse(await restored.json()).deadlineAt).toEqual(
    away.deadlineAt.toISOString(),
  );
  expect(await tables.db.select().from(workspaceGuests)).toHaveLength(4);
});

test('기한과 삭제 요청은 즉시 접근을 막고 저장소 삭제 실패 시 정리 대상을 보존한다', async () => {
  const cookie = await session();
  const a = await start(cookie);
  const path = '/' + a.attemptId;
  const { db } = tables;
  const service = app.get(GuestService);
  await db
    .update(w)
    .set({
      state: 'SUBMITTED',
      endedAt: new Date(),
      cleanedAt: new Date(),
      trialExpiresAt: new Date(Date.now() - 1),
    })
    .where(eq(w.id, a.attemptId));
  expect((await request(cookie, path)).status).toBe(403);
  await service.clean();
  const other = await start(cookie);
  const response = await request(cookie, '/' + other.attemptId + '/delete', {
    confirm: true,
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('set-cookie')).toMatch(/__Host-sphinx-trial=;/);
  expect((await request(cookie, '/' + other.attemptId)).status).toBe(403);
  await db
    .update(w)
    .set({ trialRevokedAt: new Date(Date.now() - 360000) })
    .where(eq(w.id, a.attemptId));
  vi.spyOn(app.get(WorkspaceStorage), 'eraseGuest')
    .mockRejectedValueOnce(new Error('storage offline'))
    .mockResolvedValue(undefined);
  await service.clean();
  expect(await app.get(WorkspaceStore).find(a.attemptId)).toMatchObject({
    trialRevokedAt: expect.any(Date),
  });
  await service.clean();
  expect(await app.get(WorkspaceStore).find(a.attemptId)).toBeNull();
  expect(await app.get(WorkspaceStore).find(other.attemptId)).toMatchObject({
    state: 'ABANDONED',
  });
});
