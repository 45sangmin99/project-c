import { workspaceConsentVersion } from '@project-c/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GatewayLink, type CheckResult } from './gateway-link.js';
import type { PreparationProgress } from './preparation-progress.js';
import type { TaskRuntime } from './task-runtime.js';
import type { WorkspaceConfig } from './workspace-config.js';
import type { WorkspaceEvents } from './workspace-events.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.js';
import { type Attempt, minute, trialIdleWindow } from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';
import { WorkspaceSubmission } from './workspace-submission.js';
import { WorkspaceWorker } from './workspace-worker.js';

const now = Date.UTC(2027, 0, 1);
const ago = (ms: number) => new Date(now - ms);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function runtime(fields: Partial<Attempt> = {}) {
  const attempt = {
    id: 'attempt',
    userId: null,
    guestId: 'guest',
    provider: 'pi',
    state: 'RUNNING',
    lease: 'lease',
    taskId: 'pod',
    runtime: 'kubernetes',
    generation: 3,
    recoveries: 0,
    startedAt: ago(2 * trialIdleWindow),
    deadlineAt: new Date(now + 60 * minute),
    lastActivityAt: ago(trialIdleWindow),
    heartbeatAt: ago(0),
    systemCheckedAt: ago(0),
    retentionHours: 7,
    lastValidAt: ago(minute),
    lastCheckpoint: 'saved',
    lastValid: 'saved',
    consentVersion: workspaceConsentVersion,
    ...fields,
  } as Attempt;
  const store = {
    owned: async () => ({ ...attempt }),
    task: async () => ({ taskId: attempt.taskId, createdAt: ago(0) }),
    update: async (_: Attempt, values: Partial<Attempt>) =>
      Object.assign(attempt, values),
  } as unknown as WorkspaceStore;
  const config = {} as WorkspaceConfig;
  const tasks = {
    describe: async () => ({ state: 'ready', route: { ip: '10.0.0.1' } }),
  } as unknown as TaskRuntime;
  const gateway = new GatewayLink(store, tasks, config);
  const info: CheckResult = {
    provider: 'pi',
    loginReady: true,
    busy: false,
    aiBusy: false,
    connected: true,
    collector: true,
    bytes: 0,
    warnings: [],
    models: ['raon-1-mini'],
    supportsTrial: true,
  };
  const receipt = { valid: true, savedAt: ago(0).toISOString() };
  const logs = { complete: true };
  const call = vi
    .spyOn(gateway, 'call')
    .mockImplementation(async (_, op, schema) => {
      if (op === 'save') return schema.parse(receipt);
      if (op === 'flush') return schema.parse(logs);
      if (op === 'probe' || op === 'check') return schema.parse(info);
      return schema.parse({});
    });
  const files = {
    collect: async () => undefined,
    finalize: async () => 'submission',
  } as unknown as WorkspaceStorage;
  const events = {
    gaps: async () => [],
    resumable: async () => ({
      lines: [{ role: 'user', text: '저장한 질문' }],
      sessions: [],
    }),
    writeIndex: async () => undefined,
  } as unknown as WorkspaceEvents;
  const submission = new WorkspaceSubmission(store, files, events, gateway);
  const lifecycle = new WorkspaceLifecycle(
    store,
    config,
    tasks,
    gateway,
    files,
    submission,
    { set: vi.fn(), clear: vi.fn() } as unknown as PreparationProgress,
  );
  const worker = new WorkspaceWorker(
    config,
    store,
    lifecycle,
    submission,
    files,
  );
  const step = () => worker.step({ ...attempt });
  return { attempt, info, receipt, logs, gateway, call, step, lifecycle };
}

test.each(['RUNNING', 'SAVING', 'AWAY', 'PREPARING', 'READY'] as const)(
  '체험 제한 시간이 끝나면 %s 상태에서도 자동 제출하고 답안 작성 기한을 준다',
  async (state) => {
    const { attempt, step } = runtime({
      state,
      deadlineAt: ago(0),
      taskId: state === 'AWAY' ? null : 'pod',
      trialExpiresAt: new Date(now + minute),
    });
    await step();
    expect(attempt).toMatchObject({
      state: 'SUBMITTING',
      trialExpiresAt: null,
    });
    await step();
    expect(attempt).toMatchObject({
      state: 'SUBMITTED',
      trialExpiresAt: new Date(now + 7 * 60 * minute),
    });
  },
);

test('체험 기능이 없는 이미지에서는 시작하지 않고 복귀 기한도 늘리지 않는다', async () => {
  const initial = runtime({
    state: 'PREPARING',
    startedAt: null,
    lastCheckpoint: null,
  });
  initial.info.supportsTrial = undefined;
  await initial.step();
  expect(initial.attempt.state).toBe('INVALIDATED');

  const expires = new Date(now + minute);
  const restored = runtime({ state: 'PREPARING', trialExpiresAt: expires });
  restored.info.supportsTrial = undefined;
  await restored.step();
  expect(restored.attempt).toMatchObject({
    state: 'AWAY',
    trialExpiresAt: expires,
    lastCheckpoint: 'saved',
  });
});

test('체험 복원은 중계 서버의 저장소 권한 없이 이전 대화를 복구한다', async () => {
  const { attempt, step, call } = runtime({ state: 'PREPARING' });
  await step();
  expect(attempt.state).toBe('READY');
  expect(call.mock.calls.find(([, op]) => op === 'restore')?.[3]).toEqual({
    history: [{ role: 'user', text: '저장한 질문' }],
    sessions: [],
  });
});

test('조회와 AI 승인 대기는 무활동 시각을 연장하지 않는다', async () => {
  const { attempt, info, step } = runtime({
    lastActivityAt: ago(trialIdleWindow - 1),
  });
  info.busy = true;
  await step();
  expect(attempt.state).toBe('RUNNING');
  expect(attempt.lastActivityAt).toEqual(ago(trialIdleWindow - 1));
  vi.advanceTimersByTime(1);
  await step();
  expect(attempt.state).toBe('SAVING');
});

test('실행 중인 AI와 완료된 응답은 반영하되 같은 완료를 다시 세지 않는다', async () => {
  const { attempt, info, step } = runtime();
  info.aiBusy = true;
  info.aiProgressAt = now;
  await step();
  expect(attempt.state).toBe('RUNNING');
  expect(attempt.lastActivityAt).toEqual(ago(0));
  info.aiBusy = false;
  info.aiCompletedAt = now + 500;
  vi.advanceTimersByTime(1000);
  await step();
  vi.advanceTimersByTime(1000);
  await step();
  expect(attempt.lastActivityAt).toEqual(new Date(now + 500));
});

test('연결이 끊기면 AI가 일하고 있어도 10분 후 보관하고 자동 제출하지 않는다', async () => {
  const { attempt, info, step } = runtime({
    disconnectedAt: ago(10 * minute - 1),
  });
  info.connected = false;
  info.aiBusy = true;
  await step();
  expect(attempt.state).toBe('RUNNING');
  vi.advanceTimersByTime(1);
  await step();
  expect(attempt.state).toBe('SAVING');
  Object.assign(attempt, {
    state: 'AWAY',
    taskId: null,
    deadlineAt: new Date(Date.now() + minute),
  });
  await step();
  expect(attempt.state).toBe('AWAY');
});

test('저장 응답과 같은 세대의 사본 및 기록을 확인한 뒤에만 복귀 기한을 시작한다', async () => {
  const { attempt, step, receipt, logs } = runtime({ state: 'SAVING' });
  receipt.valid = false;
  await step();
  expect(attempt.state).toBe('SAVING');
  receipt.valid = true;
  await step();
  expect(attempt.state).toBe('SAVING');
  attempt.lastValidAt = ago(0);
  logs.complete = false;
  await step();
  expect(attempt.state).toBe('SAVING');
  logs.complete = true;
  await step();
  expect(attempt.state).toBe('AWAY');
  expect(attempt.trialExpiresAt).toEqual(new Date(now + 7 * 60 * minute));
});

test('저장이 끝나기 전 세대가 바뀌면 새 작업 공간을 회수하지 않는다', async () => {
  const { attempt, step } = runtime({
    state: 'SAVING',
    lastValidAt: ago(0),
  });
  const pending = step();
  attempt.generation++;
  await pending;
  expect(attempt.state).toBe('SAVING');
});

test('복구 횟수를 초과한 체험은 마지막 확인된 사본을 보존하고 제출하지 않는다', async () => {
  const { attempt, lifecycle } = runtime({ recoveries: 2 });
  await lifecycle.fault(attempt, 'confirmed-user-limit');
  expect(attempt.state).toBe('AWAY');
  expect(attempt.lastCheckpoint).toBe('saved');
  expect(attempt.trialExpiresAt).toEqual(new Date(now + 7 * 60 * minute));
});

test('체험 제출은 회원용 10분 만료 대신 발급한 보관 기한을 적용한다', async () => {
  vi.stubEnv('WORKSPACE_REQUIRE_FOLLOWUP', 'true');
  const { attempt, step } = runtime({
    state: 'SUBMITTING',
    lastValidAt: ago(0),
    submittingAt: ago(1000),
  });
  await step();
  expect(attempt).toMatchObject({
    state: 'SUBMITTED',
    reviewSeenAt: null,
    trialExpiresAt: new Date(now + 7 * 60 * minute),
    submissionRef: 'submission',
  });
});
