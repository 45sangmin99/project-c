import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  type WorkspaceBatch,
  workspaceConsentVersion,
} from '@project-c/contracts';
import {
  workspaceRuntimeControls as controls,
  workspaces as w,
  workspaceTasks as tasks,
} from '@project-c/database';
import { asc, eq } from 'drizzle-orm';
import {
  createSeparateTables,
  type SeparateTables,
} from '../proctoring/separate-tables.fixture.js';
import { createMember } from '../identity/members.fixture.js';
import { admission } from './workspace-admission.js';
import { GatewayLink } from './gateway-link.js';
import { PreparationProgress } from './preparation-progress.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore, ownerOf } from './workspace-store.js';
import { WorkspaceEvents } from './workspace-events.js';
import { WorkspaceWorker } from './workspace-worker.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.js';
import { WorkspaceSubmission } from './workspace-submission.js';
import { WorkspaceService } from './workspace.service.js';
import { fixture, TestCluster } from './pod.fixture.js';
import { ClusterClient } from './kube-client.js';
import { TaskRuntime } from './task-runtime.js';
import { collectorCredential } from './collector-credential.js';
import { minute } from './workspace-policy.js';

let tables: SeparateTables;
beforeEach(async () => {
  tables = await createSeparateTables();
}, 30000);
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await tables.db.$client.end();
  await tables.drop();
});
function setup() {
  const { db } = tables;
  const { config } = fixture();
  const cluster = new TestCluster();
  vi.spyOn(ClusterClient.prototype, 'send').mockImplementation(
    cluster.send.bind(cluster),
  );
  const runtime = new TaskRuntime(config);
  const store = new WorkspaceStore(db, config);
  const gateway = new GatewayLink(store, runtime, config);
  const command = vi.spyOn(gateway, 'command').mockResolvedValue(undefined);
  const check = vi.spyOn(gateway, 'check').mockResolvedValue({
    loginReady: true,
    provider: 'raon',
    models: ['raon-1-mini'],
    collector: true,
    connected: true,
    busy: false,
    warnings: [],
    bytes: 0,
  });
  const progress = new PreparationProgress();
  const files = new WorkspaceStorage(config);
  vi.spyOn(files, 'cleanup').mockResolvedValue(undefined);
  const events = new WorkspaceEvents(store, files);
  const submission = new WorkspaceSubmission(store, files, events, gateway);
  const lifecycle = new WorkspaceLifecycle(
    store,
    config,
    runtime,
    gateway,
    files,
    submission,
    progress,
  );
  const worker = new WorkspaceWorker(
    config,
    store,
    lifecycle,
    submission,
    files,
  );
  const api = new WorkspaceService(store, config, gateway, files, progress);
  async function register() {
    const user = await createMember(db);
    await api.agree(user.id, {
      version: workspaceConsentVersion,
      training: false,
      required: true,
    });
    return user.id;
  }
  const create = (user: string) =>
    api.create(user, { problemId: 'test-case' }, randomUUID());
  return {
    api,
    gate: gateway,
    events,
    db,
    store,
    cluster,
    worker,
    create,
    register,
    config,
    runtime,
    files,
    check,
    command,
  };
}
test('개발 동시 요청 10명과 대기 5명, 초과 차단 및 FIFO 승격, 회수 중 신규 입장 차단', async () => {
  const { register, create, db, store, api, config, worker } = setup();
  const ids = await Promise.all(Array.from({ length: 16 }, () => register()));
  const responses = await Promise.allSettled(ids.slice(0, 15).map(create));
  expect(responses.every((r) => r.status === 'fulfilled')).toBe(true);
  await expect(create(ids[15])).rejects.toThrow();
  const rows = await db.select().from(w).orderBy(asc(w.queueOrder));
  expect(rows.filter((r) => r.state === 'PREPARING')).toHaveLength(10);
  const queue = rows.filter((r) => r.state === 'QUEUED');
  expect(queue).toHaveLength(5);
  for (const [i, a] of queue.entries()) {
    expect(a.deadlineAt).toBeNull();
    expect(a.wakeAt).toBeNull();
    expect((await api.get(ownerOf(a), a.id)).queuePosition).toBe(i + 1);
    await expect(api.ticket(ownerOf(a), a.id)).rejects.toThrow();
  }
  const first = rows[0];
  await api.abandon(ownerOf(first), first.id);
  await expect(create(ids[15])).rejects.toThrow();
  await worker.step(await store.owned(ownerOf(first), first.id));
  const last = await create(ids[15]);
  expect(last.state).toBe('QUEUED');
  expect((await store.owned(ownerOf(queue[0]), queue[0].id)).state).toBe(
    'PREPARING',
  );
  expect((await api.get(ids[15], last.attemptId)).queuePosition).toBe(5);
  await db
    .insert(controls)
    .values({ runtimeId: config.runtimeId, drainOwner: 'run-1' });
  await expect(
    db.transaction((tx) => admission(tx, config, true)),
  ).rejects.toThrow('정리');
}, 60000);
test('응시 요청, 준비, 저장 요청 인증, 시작과 재접속, 10분 단절, 제출물 확인, 배정 삭제', async () => {
  const {
    register,
    create,
    db,
    store,
    api,
    config,
    worker,
    runtime,
    cluster,
    check,
    gate,
    files,
  } = setup();
  const user = await register();
  const { attemptId: id } = await create(user);
  const read = () => store.owned(user, id);
  expect(cluster.created).toBe(0);
  await worker.step(await read());
  const ready = await read();
  expect(ready).toMatchObject({ state: 'READY', taskId: cluster.uid });
  const assignment = await store.task(ready);
  expect(assignment).toMatchObject({ ready: true, internalIp: '10.88.43.18' });
  const token =
    'Bearer ' + collectorCredential(config.signingKey, id, ready.generation);
  await expect(store.collector(id, randomUUID(), token)).rejects.toThrow();
  await expect(
    store.collector(randomUUID(), cluster.uid, token),
  ).rejects.toThrow();
  await expect(
    store.collector(id, cluster.uid, 'Bearer ' + 'x'.repeat(43)),
  ).rejects.toThrow();
  expect((await store.collector(id, cluster.uid, token)).id).toBe(id);
  await expect(
    api.start(user, id, { model: 'raon-1-mini', provider: 'antigravity' }),
  ).rejects.toThrow();
  await api.start(user, id, { model: 'raon-1-mini', provider: 'raon' });
  for (let i = 0; i < 2; i++) {
    const { ticket } = await api.ticket(user, id);
    const connected = await store.consume(user, id, ticket);
    expect((await runtime.resolve(connected, assignment)).taskId).toBe(
      cluster.uid,
    );
    await expect(store.consume(user, id, ticket)).rejects.toThrow();
  }
  await store.update(await read(), {
    disconnectedAt: new Date(Date.now() - 10 * minute),
  });
  check.mockResolvedValueOnce({
    loginReady: true,
    models: [],
    connected: false,
    collector: true,
    busy: false,
    bytes: 0,
    warnings: [],
  });
  await worker.step(await read());
  const submitting = await read();
  expect(submitting.state).toBe('SUBMITTING');
  await store.update(submitting, {
    lastCheckpoint: 'current',
    lastValid: 'previous',
    lastValidAt: new Date(),
    submittingAt: new Date(Date.now() - 2 * minute),
  });
  vi.spyOn(gate, 'call').mockImplementation(async (_attempt, method, schema) =>
    schema.parse(method === 'flush' ? { complete: true } : { valid: false }),
  );
  const finalize = vi
    .spyOn(files, 'finalize')
    .mockResolvedValue('verified/manifest.json');
  const index = vi.spyOn(files, 'put').mockResolvedValue(undefined);
  vi.spyOn(files, 'manifest').mockResolvedValue({ files: [] });
  await worker.step(await read());
  expect(index).toHaveBeenCalledTimes(1);
  expect(index.mock.calls[0][0]).toMatch(/activity-index\.json$/);
  expect(JSON.parse(index.mock.calls[0][1].toString())).toMatchObject({
    attemptId: id,
    manifest: 'verified/manifest.json',
    fallbackAt: expect.any(String),
    schemaVersion: 2,
  });
  expect(finalize).toHaveBeenCalledWith(
    expect.objectContaining({ id }),
    'previous',
  );
  const result = await read();
  expect(result.state).toBe('SUBMITTED');
  expect(result.fallbackAt).not.toBeNull();
  await expect(worker.step(result)).rejects.toThrow();
  expect((await read()).cleanedAt).toBeNull();
  await worker.step(await read());
  expect((await read()).cleanedAt).not.toBeNull();
  expect(cluster.assignments.size).toBe(0);
  const [retired] = await db
    .select()
    .from(tasks)
    .where(eq(tasks.attemptId, id));
  expect(retired).toMatchObject({ internalIp: null, ready: false });
  await expect(runtime.resolve(ready, retired)).rejects.toThrow();
  await expect(store.collector(id, cluster.uid, token)).rejects.toThrow();
}, 30000);
test('5분 이내 장애는 남은 시간으로 재개하고 5분 초과 시 무효와 재응시를 허용한다', async () => {
  const { register, create, store, api, worker, check, command } = setup();
  const user = await register();
  const { attemptId: id } = await create(user);
  const read = () => store.owned(user, id);
  await worker.step(await read());
  await api.start(user, id, { model: 'raon-1-mini', provider: 'raon' });
  const at = new Date(Date.now() - 2 * minute);
  const before = await store.update(await read(), {
    startedAt: at,
    systemCheckedAt: at,
    deadlineAt: new Date(Date.now() - minute),
  });
  check.mockResolvedValueOnce({
    loginReady: true,
    models: [],
    connected: true,
    collector: true,
    busy: false,
    bytes: 0,
    warnings: [],
    suspendedAt: at.getTime(),
  });
  await worker.step(before);
  const resumed = await read();
  expect(resumed.deadlineAt?.getTime()).toBeGreaterThan(Date.now() + 50000);
  expect(command).toHaveBeenCalledWith(
    expect.anything(),
    'resume',
    expect.anything(),
  );
  await worker.step(
    await store.update(resumed, {
      systemCheckedAt: new Date(Date.now() - 6 * minute),
    }),
  );
  expect((await read()).state).toBe('INVALIDATED');
  expect((await create(user)).attemptId).not.toBe(id);
}, 30000);
test('명시적으로 역질문을 켠 응시만 미접속 후 미완료로 전환하고 저장본과 기록을 정리한다', async () => {
  const { register, create, store, worker, files, config } = setup();
  const user = await register();
  const { attemptId: id } = await create(user);
  const read = () => store.owned(user, id);
  await store.update(await read(), {
    state: 'SUBMITTED',
    submissionId: randomUUID(),
    submissionRef: 'key',
    endedAt: new Date(),
  });
  await worker.expireReviews();
  expect((await read()).state).toBe('SUBMITTED');
  await store.update(await read(), {
    runtimeId: 'other-dev',
    reviewSeenAt: new Date(Date.now() - 11 * minute),
  });
  await worker.expireReviews();
  expect((await read()).state).toBe('SUBMITTED');
  await store.update(await read(), { runtimeId: config.runtimeId });
  await worker.expireReviews();
  expect(await read()).toMatchObject({
    state: 'INCOMPLETE',
    submissionRef: null,
  });
  await worker.step(await read());
  expect(files.cleanup).toHaveBeenCalledWith(
    expect.objectContaining({ state: 'INCOMPLETE' }),
  );
}, 30000);

test('실제 DB에서 역순 묶음·재전송·충돌·이전 세대 거절·정리를 구별한다', async () => {
  const { register, create, store, api, worker, events, files } = setup();
  const user = await register();
  const { attemptId: id } = await create(user);
  const read = () => store.owned(user, id);
  await worker.step(await read());
  const initial = await read();
  const time = new Date().toISOString();
  const batch = (
    n: number,
    sequence: number,
    action = 'tab.hidden',
  ): WorkspaceBatch => ({
    attemptId: id,
    batchNumber: n,
    events: [
      {
        sequence,
        timestamp: time,
        type: 'web.action',
        actor: 'USER',
        source: 'web',
        parentSequence: null,
        content: { action, secret: 'never-keep' },
      },
    ],
  });
  const save = vi
    .spyOn(files, 'writeBatch')
    .mockImplementation(
      async (_, digest) => 'workspaces/' + id + '/logs/' + digest,
    );
  const put = vi.spyOn(files, 'put').mockResolvedValue(undefined);
  await expect(events.receive(initial, batch(1, 1))).rejects.toThrow();
  await api.start(user, id, { model: 'raon-1-mini', provider: 'raon' });
  const live = await read();
  await expect(events.receive(live, batch(2, 2))).resolves.toMatchObject({
    acceptedThrough: 0,
    missing: [[1, 1]],
  });
  await Promise.all([
    events.receive(live, batch(1, 1)),
    events.receive(live, batch(1, 1)),
  ]);
  await expect(events.receive(live, batch(3, 1))).resolves.toMatchObject({
    acceptedThrough: 2,
    missing: [],
  });
  expect(save).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(save.mock.calls)).not.toContain('never-keep');
  await expect(
    events.receive(live, batch(1, 1, 'focus.returned')),
  ).rejects.toThrow();
  expect(put).toHaveBeenCalledOnce();
  expect(put.mock.calls[0][1].toString()).toBe('[[1,1]]');
  expect((await read()).logsIncomplete).toBe(true);
  expect(await events.gaps(await read())).toEqual([]);
  await expect(
    events.receive({ ...live, generation: live.generation + 1 }, batch(4, 3)),
  ).rejects.toThrow();
  await expect(
    events.receive({ ...live, taskId: randomUUID() }, batch(4, 3)),
  ).rejects.toThrow();
  await expect(
    events.recordActions(await register(), id, {
      id: randomUUID(),
      actions: [{ action: 'tab.hidden' }],
    }),
  ).rejects.toThrow();
  await api.abandon(user, id);
  // 첫 삭제 요청 후 Pod가 아직 남아 있으면 정리를 다음 회차까지 미룬다.
  await expect(worker.step(await read())).rejects.toMatchObject({
    response: { code: 'DRAINING' },
  });
  expect(files.cleanup).not.toHaveBeenCalled();
  await worker.step(await read());
  expect((await read()).lastSequence).toBe(0);
  expect((await read()).lastBatch).toBe(0);
  expect(files.cleanup).toHaveBeenCalled();
  expect(await events.gaps(await read())).toEqual([]);
});
test('웹 조작을 중복 전송하거나 채팅 응답과 동시에 기록해도 순번은 한 번씩 확정된다', async () => {
  const { register, create, store, db, files, events } = setup();
  const user = await register();
  const { attemptId: id } = await create(user);
  await db
    .update(w)
    .set({
      provider: 'assessment',
      taskId: null,
      model: 'raon-1-mini',
      state: 'RUNNING',
      startedAt: new Date(),
      deadlineAt: new Date(Date.now() + minute),
    })
    .where(eq(w.id, id));
  const a = await store.owned(user, id);
  let prior: Buffer | null = null;
  vi.spyOn(files, 'reserveActions').mockImplementation(async (_, bytes) => {
    const old = prior;
    prior ??= bytes;
    return old;
  });
  const save = vi
    .spyOn(files, 'writeBatch')
    .mockImplementation(
      async (_, digest) => 'workspaces/' + id + '/logs/' + digest,
    );
  const request = {
    id: randomUUID(),
    actions: [{ action: 'paste' as const, characters: 30, slot: 0 }],
  };
  await Promise.all([
    events.recordActions(user, id, request),
    events.recordActions(user, id, request),
    events.recordBrowserTurn(a, {
      question: '질문',
      answer: '답변',
      askedAt: new Date(),
    }),
  ]);
  const all = save.mock.calls.flatMap(([batch]) => batch.events);
  expect(all.map((e) => e.sequence)).toEqual([1, 2, 3]);
  const [question, answer] = all.filter((e) => e.type.startsWith('chat.'));
  expect(answer.parentSequence).toBe(question.sequence);
  expect(answer.turnId).toBe(question.turnId);
  await expect(
    events.recordActions(user, id, {
      ...request,
      actions: [{ action: 'edit.start' }],
    }),
  ).rejects.toThrow();
  expect((await store.owned(user, id)).lastSequence).toBe(3);
});
