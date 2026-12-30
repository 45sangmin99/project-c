import { WorkspaceStorage } from './workspace-storage.js';
import { NoSuchKey } from '@aws-sdk/client-s3';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { workspaceConsentVersion, workspaceTicket } from '@project-c/contracts';
import {
  writtenReviews,
  type Database,
  workspaces,
  workspaceTasks,
  workspaceConsents,
} from '@project-c/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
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
import { GatewayLink } from './gateway-link.js';
import { WorkspaceConfig } from './workspace-config.js';
import { PreparationProgress } from './preparation-progress.js';
import { loginUntil, loginWindow } from './workspace-policy.js';
import { WorkspaceStore } from './workspace-store.js';
import { WorkspaceWorker } from './workspace-worker.js';
import { WorkspaceModule } from './workspace.module.js';

// 실제 HTTP 인증, 계약 검증, PostgreSQL 제약을 사용한다. AWS 작업자는 실행하지 않는다.
let app: INestApplication;
let tables: SeparateTables;
let base: string;
let db: Database;
const problemId = 'game-ops';
const consent = {
  version: workspaceConsentVersion,
  required: true,
  training: true,
};
const command = vi.fn(async () => ({}));
const check = vi.fn(async () => ({
  loginReady: true,
  models: ['test-model'],
  bytes: 0,
  warnings: [],
  busy: false,
  connected: true,
  collector: true,
}));

beforeAll(async () => {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const settings = {
    WORKSPACES_ENABLED: 'true',
    WORKSPACE_WEB_ORIGIN: 'https://practice.example.test',
    WORKSPACE_SIGNING_KEY: privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    WORKSPACE_PRIVATE_BUCKET: 'local-test',
    WORKSPACE_CLUSTER: 'local-test',
    WORKSPACE_DEFINITION: 'local-test:1',
    WORKSPACE_PUBLIC_SUBNET: 'subnet-1234',
    WORKSPACE_TASK_SG: 'sg-1234',
    WORKSPACE_PROBLEMS: JSON.stringify({
      [problemId]: {
        durationSeconds: 7200,
        materialsKey: 'practice-materials/game-ops/v1/manifest.json',
      },
    }),
  };
  for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
  vi.stubEnv('WORKSPACE_REDIS_URL', undefined);
  // 로컬 API를 함께 실행해도 실제 작업자가 테스트의 응시를 가져가지 못하게 한다.
  tables = await createSeparateTables();
  const module = await Test.createTestingModule({
    imports: [AppModule, WorkspaceModule],
  })
    .overrideProvider(DATABASE)
    .useValue(tables.db)
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .overrideProvider(WorkspaceWorker)
    .useValue({})
    .overrideProvider(GatewayLink)
    .useValue({ command, check })
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  db = app.get<Database>(DATABASE);
});
afterAll(async () => {
  await app?.close();
  await tables?.drop();
  vi.unstubAllEnvs();
});

function send(user: Member | null, path: string, body?: unknown, key?: string) {
  return fetch(base + '/api/v1/attempts' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      cookie: user?.cookie ?? '',
      'content-type': 'application/json',
      ...(key ? { 'idempotency-key': key } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function created(user: Member, key: string = randomUUID()) {
  const response = await send(user, '', { problemId }, key);
  expect(response.status).toBe(202);
  const data = (await response.json()) as { attemptId: string; state: string };
  expect(data).toMatchObject({
    attemptId: expect.any(String),
    state: 'PREPARING',
  });
  return data.attemptId;
}
async function agreed() {
  const user = await createMember(db);
  expect((await send(user, '/consent', consent)).status).toBe(200);
  return user;
}
async function ready(user: Member) {
  const id = await created(user);
  const taskId = randomUUID();
  await db
    .update(workspaces)
    .set({ state: 'READY', taskId, prepareUntil: new Date(Date.now() + 60000) })
    .where(eq(workspaces.id, id));
  return id;
}

test('인증과 기록 동의가 필요하고 등록되지 않은 문제는 열리지 않는다', async () => {
  const user = await createMember(db);
  const anon = await send(null, '/consent');
  expect(anon.status).toBe(401);
  expect(anon.headers.get('cache-control')).toContain('no-store');
  expect((await send(user, '', { problemId }, 'first')).status).toBe(403);
  expect(
    (await send(user, '/consent', { ...consent, required: false })).status,
  ).toBe(400);
  expect((await send(user, '/consent', consent)).status).toBe(200);
  expect((await send(user, '', { problemId })).status).toBe(400);
  expect((await send(user, '', { problemId: 'other' }, 'first')).status).toBe(
    403,
  );
  expect(
    (await send(user, '', { problemId, userId: randomUUID() }, 'second'))
      .status,
  ).toBe(400);
});

test('정원이 한 명이면 동시 요청 중 하나만 열고 회수 전에는 자리를 유지한다', async () => {
  const config = app.get(WorkspaceConfig);
  const previous = config.maxActive;
  const users = await Promise.all([agreed(), agreed()]);
  Object.assign(config, { maxActive: 1 });
  try {
    const responses = await Promise.all(
      users.map((user) => send(user, '', { problemId }, 'start')),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([202, 409]);
    const winner = responses.findIndex((r) => r.status === 202);
    const owner = users[winner];
    const other = users[1 - winner];
    expect(await responses[1 - winner].json()).toMatchObject({
      code: 'CAPACITY',
    });
    const id = await created(owner, 'start');
    expect(await created(owner, 'retry')).toBe(id);
    expect(
      (await send(owner, '', { problemId: 'other' }, 'wrong')).status,
    ).toBe(403);
    await send(owner, '/' + id + '/abandon', { confirm: true });
    expect((await send(other, '', { problemId }, 'start')).status).toBe(409);
    await db
      .update(workspaces)
      .set({ cleanedAt: new Date() })
      .where(eq(workspaces.id, id));
    expect(await created(other, 'start')).not.toBe(id);
  } finally {
    Object.assign(config, { maxActive: previous });
  }
});

test('재응시 중에도 본인이 같은 문제에 제출한 마지막 결과만 조회한다', async () => {
  const user = await agreed();
  const latest = '/latest/' + problemId;
  const result = latest + '?state=SUBMITTED';
  const completed = await created(user);
  expect(await (await send(user, result)).json()).toEqual({ attempt: null });
  await db
    .update(workspaces)
    .set({
      state: 'SUBMITTED',
      submissionId: randomUUID(),
      endedAt: new Date(),
    })
    .where(eq(workspaces.id, completed));
  const next = await created(user);
  expect(await (await send(user, latest)).json()).toMatchObject({
    attempt: { attemptId: next, state: 'PREPARING' },
  });
  expect(await (await send(user, result)).json()).toMatchObject({
    attempt: { attemptId: completed, state: 'SUBMITTED' },
  });
  expect(await (await send(await agreed(), result)).json()).toEqual({
    attempt: null,
  });
  expect(
    await (await send(user, '/latest/other?state=SUBMITTED')).json(),
  ).toEqual({ attempt: null });
  expect((await send(null, result)).status).toBe(401);
  expect((await send(user, latest + '?state=RUNNING')).status).toBe(400);
});

test('재도전한 문제는 본인 제출만 회차별로 반환한다', async () => {
  const user = await agreed();
  const ids: string[] = [];
  for (let round = 1; round <= 2; round++) {
    const id = await created(user);
    ids.push(id);
    await db
      .update(workspaces)
      .set({
        state: 'SUBMITTED',
        submissionId: randomUUID(),
        endedAt: new Date(),
      })
      .where(eq(workspaces.id, id));
  }
  await created(user);
  expect(await (await send(user, '/history')).json()).toMatchObject([
    { attemptId: ids[1], problemId, round: 2, reviewed: false },
    { attemptId: ids[0], problemId, round: 1, reviewed: false },
  ]);
  expect(await (await send(await agreed(), '/history')).json()).toEqual([]);
  expect((await send(null, '/history')).status).toBe(401);
});

test('같은 회원의 동시 요청과 재시도는 실행 요청 한 개만 등록한다', async () => {
  const user = await agreed();
  const ids = await Promise.all(
    ['same', 'same', 'second', 'third', 'fourth'].map((key) =>
      created(user, key),
    ),
  );
  expect(new Set(ids).size).toBe(1);
  const rows = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.userId, user.id));
  expect(rows).toHaveLength(1);
  expect(
    await db
      .select()
      .from(workspaceTasks)
      .where(eq(workspaceTasks.attemptId, ids[0])),
  ).toHaveLength(1);
  expect((await send(user, '', { problemId: 'other' }, 'same')).status).toBe(
    409,
  );
  const other = await agreed();
  expect((await send(other, '/' + ids[0])).status).toBe(403);
  expect(
    (await send(other, '/' + ids[0] + '/abandon', { confirm: true })).status,
  ).toBe(403);
  expect(await created(other, 'same')).not.toBe(ids[0]);
  expect(
    (await send(user, '/' + ids[0] + '/abandon', { confirm: true })).status,
  ).toBe(202);
  expect(await created(user, 'same')).toBe(ids[0]);
  expect(await created(user, 'new')).not.toBe(ids[0]);
});

test('학습 동의 철회는 진행 중인 응시에도 반영되고 기존 동의 재전송으로 뒤집히지 않는다', async () => {
  const user = await agreed();
  const id = await created(user);
  expect(
    (await send(user, '/consent/withdraw', { confirm: true })).status,
  ).toBe(200);
  await send(user, '/consent', consent);
  const [choice] = await db
    .select()
    .from(workspaceConsents)
    .where(eq(workspaceConsents.userId, user.id));
  expect(choice).toMatchObject({ training: false, erasePending: true });
  expect((await app.get(WorkspaceStore).owned(user.id, id)).training).toBe(
    false,
  );
});

test('접속권은 본인만 한 번 쓸 수 있고 시작 전의 자료와 내부 수집 경로는 보호된다', async () => {
  const owner = await agreed();
  const id = await ready(owner);
  const store = app.get(WorkspaceStore);
  const a = await store.owned(owner.id, id);
  const { ticket, wsUrl } = workspaceTicket.parse(
    await (await send(owner, '/' + id + '/tickets', {})).json(),
  );
  expect(wsUrl).toBe('wss://practice.example.test/ws/v1/attempts/' + id);
  await expect(store.consume(randomUUID(), id, ticket)).rejects.toMatchObject({
    status: 403,
  });
  const results = await Promise.allSettled([
    store.consume(owner.id, id, ticket),
    store.consume(owner.id, id, ticket),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const path = '/internal/v1/attempts/' + id + '/restore';
  expect((await fetch(base + path)).status).toBe(401);
  expect((await fetch(base + '/api' + path)).status).toBe(404);
  const auth = {
    authorization: 'Bearer ' + store.collectorToken(a),
    'x-task-id': a.taskId ?? '',
  };
  expect((await fetch(base + path, { headers: auth })).status).toBe(403);
  expect(
    (
      await fetch(base + path, {
        headers: { ...auth, 'x-task-id': randomUUID() },
      })
    ).status,
  ).toBe(403);
  const heartbeat = await fetch(
    base + '/internal/v1/attempts/' + id + '/heartbeat',
    {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ sequence: 0, batchNumber: 0, backup: 'ok' }),
    },
  );
  expect(heartbeat.status).toBe(200);
  const invalidHook = await fetch(
    base + '/internal/v1/attempts/' + id + '/event-batches',
    {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        attemptId: id,
        batchNumber: 1,
        events: [
          {
            sequence: 1,
            timestamp: new Date().toISOString(),
            actor: 'AI',
            source: 'hook',
            type: 'tool.call',
            parentSequence: null,
            content: { tool: 'read_file', args: { path: 'unexpected' } },
          },
        ],
      }),
    },
  );
  expect(invalidHook.status).toBe(400);
});

test('시작 후 선택 모델을 고정하고 재제출 시 제출 번호와 마감 시각을 유지한다', async () => {
  const user = await agreed();
  const id = await ready(user);
  const start = { provider: 'raon', model: 'test-model' };
  const route = '/' + id;
  expect(
    (await send(user, route + '/start', { ...start, model: 'unavailable' }))
      .status,
  ).toBe(409);
  const started = await send(user, route + '/start', start);
  expect(started.status).toBe(200);
  const running = (await started.json()) as {
    state: string;
    deadlineAt: string;
  };
  expect(running.state).toBe('RUNNING');
  expect(
    await (await send(user, route + '/start', start)).json(),
  ).toMatchObject({ deadlineAt: running.deadlineAt });
  expect(
    (await send(user, route + '/start', { ...start, model: 'other' })).status,
  ).toBe(409);
  const body = { stopActiveRun: false, confirmWarnings: false };
  const first = await send(user, route + '/submit', body, 'commit');
  expect(first.status).toBe(202);
  const result = await first.json();
  expect(result).toMatchObject({
    state: 'SUBMITTING',
    submissionId: expect.any(String),
  });
  expect(
    await (await send(user, route + '/submit', body, 'commit')).json(),
  ).toEqual(result);
  expect((await send(user, route + '/abandon', { confirm: true })).status).toBe(
    409,
  );
});

test('미리 만든 환경은 풀이 화면을 열 때부터 로그인 시간을 재고, 열기 전에만 정리한다', async () => {
  const hold = async (user: Member) => {
    const response = await send(
      user,
      '',
      { problemId, hold: true },
      randomUUID(),
    );
    const { attemptId } = (await response.json()) as { attemptId: string };
    return attemptId;
  };
  const find = async (id: string) =>
    (await db.select().from(workspaces).where(eq(workspaces.id, id)))[0];
  const minutesLeft = (until: Date | null) =>
    until && Math.round((until.getTime() - Date.now()) / 60_000);

  const user = await agreed();
  const id = await hold(user);
  // 준비를 마쳐도 기다리는 시간을 줄이지 않는다.
  const prepareUntil = loginUntil(await find(id));
  expect(minutesLeft(prepareUntil)).toBe(15);
  await db
    .update(workspaces)
    .set({ state: 'READY', taskId: randomUUID(), prepareUntil })
    .where(eq(workspaces.id, id));

  expect((await send(user, `/${id}/enter`, {})).status).toBe(200);
  const entered = (await find(id)).prepareUntil;
  expect(minutesLeft(entered)).toBe(loginWindow / 60_000);
  // 다시 열어도 늘어나지 않고, 연 뒤에는 준비 화면이 지우지 못한다.
  await send(user, `/${id}/enter`, {});
  await send(user, `/${id}/release`, {});
  expect(await find(id)).toMatchObject({
    state: 'READY',
    prepareUntil: entered,
  });

  const leaver = await agreed();
  const left = await hold(leaver);
  expect((await send(user, `/${left}/release`, {})).status).toBe(403);
  await send(leaver, `/${left}/release`, {});
  expect((await find(left)).state).toBe('ABANDONED');

  // 준비가 끝나기 전에 풀이 화면을 열면 평소처럼 준비된 때부터 5분이다.
  const early = await agreed();
  const opened = await hold(early);
  await send(early, `/${opened}/enter`, {});
  expect(minutesLeft(loginUntil(await find(opened)))).toBe(5);
});

test('준비하는 동안에만 어디까지 됐는지 알리고, 다시 켠 환경에는 앞의 단계를 보여 주지 않는다', async () => {
  const user = await agreed();
  const id = await created(user);
  const [task] = await db
    .select()
    .from(workspaceTasks)
    .where(eq(workspaceTasks.attemptId, id));
  const find = async () =>
    (await (await send(user, '/' + id)).json()) as { preparing: unknown };
  expect((await find()).preparing).toBeNull();

  app.get(PreparationProgress).set(task, 'downloading');
  expect((await find()).preparing).toEqual({
    stage: 'downloading',
    since: task.createdAt.toISOString(),
  });

  await db
    .update(workspaces)
    .set({ generation: 2 })
    .where(eq(workspaces.id, id));
  expect((await find()).preparing).toBeNull();
  await db
    .update(workspaces)
    .set({ generation: 1, state: 'READY', taskId: randomUUID() })
    .where(eq(workspaces.id, id));
  expect((await find()).preparing).toBeNull();
});

test('서술형은 한 번만 확정하고 본인 재응시만 날짜순으로, 순위는 한 사람당 한 번 집계한다', async () => {
  const owner = await agreed(),
    other = await agreed();
  const storage = app.get(WorkspaceStorage);
  const grade = {
    scores: { 기술: 81, 의도: 72, 인지: 34 },
    feedback: { 기술: '테스트', 의도: '이유', 인지: '분기' },
    summary: '변화',
    next: '다음',
  };
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  const model = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url, init) => {
      if (!String(url).startsWith('https://raon-api.'))
        return realFetch(url, init);
      calls.push(String(init?.body));
      const content =
        calls.length === 4 ? '설명을 보완해 보세요' : JSON.stringify(grade);
      return new Response(
        'data: ' +
          JSON.stringify({
            choices: [{ delta: { content }, finish_reason: 'stop' }],
          }) +
          '\n\ndata: [DONE]\n',
      );
    });
  vi.stubEnv('RAON_API_KEY', 'test');
  const get = vi
    .spyOn(storage, 'get')
    .mockRejectedValue(new NoSuchKey({ message: 'missing', $metadata: {} }));
  const manifest = vi.spyOn(storage, 'manifest').mockResolvedValue({
    files: [{ path: 'index.ts', size: 30, sha256: 'a'.repeat(64) }],
  });
  const open = vi
    .spyOn(storage, 'open')
    .mockResolvedValue({ path: 'index.ts', text: 'if (n > 0) n--;' });
  async function submit(user: Member, day: number) {
    const id = await created(user);
    await db
      .update(workspaces)
      .set({
        state: 'SUBMITTED',
        submissionId: randomUUID(),
        submissionRef: 'manifest',
        endedAt: new Date(Date.UTC(2026, 4, day)),
      })
      .where(eq(workspaces.id, id));
    return '/' + id + '/analysis/written';
  }
  const input = { answer: '남은 수량을 줄입니다', file: 'index.ts' };
  try {
    const first = await submit(owner, 1);
    expect(await (await send(owner, first)).json()).toEqual({
      state: 'written',
    });
    const files = first.replace('/analysis/written', '/submission');
    expect((await send(owner, files)).status).toBe(403);
    expect((await send(owner, files + '?path=index.ts')).status).toBe(403);
    expect(open).not.toHaveBeenCalled();
    expect(manifest).not.toHaveBeenCalled();
    expect((await send(other, first, input)).status).toBe(403);
    expect((await send(owner, first, { answer: ' ' })).status).toBe(400);
    expect(
      await (await send(owner, first, { answer: input.answer })).json(),
    ).toMatchObject({
      state: 'complete',
      grade,
    });
    expect(calls[0]).toContain('n--');
    expect((await send(owner, files)).status).toBe(200);
    expect((await send(owner, files + '?path=index.ts')).status).toBe(200);
    expect((await send(other, files + '?path=index.ts')).status).toBe(403);
    vi.stubEnv('DEMO_MODE', 'true');
    const demo = await (await send(owner, first)).json();
    expect(demo).toMatchObject({ grade, ranking: { participants: 101 } });
    expect(demo.ranking.retryGain).toBeUndefined();
    const projection = demo.ranking.projection;
    expect(projection.axis).toBe('인지');
    expect(projection.gap).toBe(5);
    expect(projection.rank).toBeLessThanOrEqual(demo.ranking.overall);
    expect(await (await send(owner, '/best-ranks')).json()).toEqual({
      [problemId]: { rank: demo.ranking.overall, participants: 101 },
    });
    expect(await (await send(other, '/best-ranks')).json()).toEqual({});
    expect((await send(null, '/best-ranks')).status).toBe(401);
    expect(demo.ranking.average.인지).toBeGreaterThan(50);
    expect(demo.ranking.average.인지).toBeLessThan(80);
    expect(await (await send(owner, first)).json()).toEqual(demo);
    vi.stubEnv('DEMO_MODE', 'false');
    grade.scores.인지 = 95;
    await send(other, await submit(other, 2), input);
    grade.scores.인지 = 60;
    const second = await submit(owner, 3);
    const result = await (await send(owner, second, input)).json();
    expect(result).toMatchObject({
      ranking: {
        participants: 2,
        overall: 2,
        skills: { 기술: 1, 의도: 1, 인지: 2 },
        average: { 인지: 78 },
      },
      rounds: [
        { round: 1, label: '05.01', scores: { 인지: 34 } },
        { round: 2, label: '05.03', scores: { 인지: 60 } },
      ],
      points: [
        { label: '05.01', score: 34 },
        { label: '05.03', score: 60 },
      ],
    });
    expect(
      await (await send(owner, second, { ...input, answer: '변경' })).json(),
    ).toEqual(result);
    expect(await (await send(other, '/best-ranks')).json()).toEqual({
      [problemId]: { rank: 1, participants: 2 },
    });
    expect(await (await send(owner, '/best-ranks')).json()).toEqual({
      [problemId]: { rank: 2, participants: 2 },
    });
    expect(calls).toHaveLength(3);
    expect(
      await (
        await send(owner, second + '/chat', { question: '인지가 어때요?' })
      ).json(),
    ).toEqual({ reply: '설명을 보완해 보세요' });
    // 본인과 한 번만 응시한 사람은 제외하고, 세 번째 점수는 평균에 섞지 않는다.
    for (let i = 0; i < 5; i++) {
      const peer = await agreed();
      for (const [day, score] of [
        [4, 40],
        [5, 43 + i],
        [6, 90],
      ]) {
        const attemptId = (await submit(peer, day)).split('/')[1];
        await db.insert(writtenReviews).values({
          attemptId,
          ...input,
          report: { ...grade, scores: { ...grade.scores, 인지: score } },
        });
      }
      const view = (await (await send(owner, second)).json()) as {
        ranking: { retryGain?: unknown };
      };
      if (i < 4) expect(view.ranking.retryGain).toBeUndefined();
      else
        expect(view.ranking.retryGain).toEqual({ 기술: 0, 의도: 0, 인지: 5 });
    }
    // 마지막 결과보다 이전 결과가 좋으면 이전 순위를 표시한다.
    for (const [day, score] of [
      [7, 100],
      [8, 0],
    ]) {
      const attemptId = (await submit(owner, day)).split('/')[1];
      await db.insert(writtenReviews).values({
        attemptId,
        ...input,
        report: { ...grade, scores: { ...grade.scores, 인지: score } },
      });
    }
    const history = await (await send(owner, first)).json();
    expect(history.rounds).toMatchObject([
      { round: 1, attemptId: first.split('/')[1], scores: { 인지: 34 } },
      { round: 2, attemptId: second.split('/')[1], scores: { 인지: 60 } },
      { round: 3, scores: { 인지: 100 } },
      { round: 4, scores: { 인지: 0 } },
    ]);
    expect(history.rounds[0]).not.toHaveProperty('answer');
    expect(await (await send(owner, '/best-ranks')).json()).toEqual({
      [problemId]: { rank: 1, participants: 7 },
    });
  } finally {
    model.mockRestore();
    get.mockRestore();
    open.mockRestore();
    manifest.mockRestore();
  }
});
