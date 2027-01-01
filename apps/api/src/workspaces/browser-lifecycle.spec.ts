import { workspaceConsentVersion } from '@project-c/contracts';
import {
  problemVersions,
  workspaceConsents,
  workspaces,
  workspaceTasks,
} from '@project-c/database';
import { expect, test, vi } from 'vitest';
import type { GatewayLink } from './gateway-link.js';
import type { PreparationProgress } from './preparation-progress.js';
import type { TaskRuntime } from './task-runtime.js';
import type { WorkspaceConfig } from './workspace-config.js';
import type { WorkspaceEvents } from './workspace-events.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.js';
import { type Attempt, hash, loginWindow, status } from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';
import { WorkspaceSubmission } from './workspace-submission.js';
import { WorkspaceWorker } from './workspace-worker.js';
import { WorkspaceService } from './workspace.service.js';

vi.mock('./browser-answers.js', () => ({
  prepareBrowserAnswers: async () => 'initial',
}));
vi.mock('../catalog/attempt-version.js', () => ({
  settingsForAttempt: async () => ({
    problemVersionId: 'version',
    durationSeconds: 60,
  }),
  attemptStatus: (_: unknown, a: Attempt) => status(a),
}));

const problemId = 'rastra-one';
const start = { provider: 'raon', model: 'raon-1-mini' } as const;
const submit = { confirmWarnings: true, stopActiveRun: false };

// 이중 저장 검사를 위해 처음 읽은 응시와 잠금 직후의 응시를 구분한다.
function fixture(rastraKind = 'knowledge', origin = 'rastra') {
  const a = {
    id: 'one',
    userId: 'owner',
    taskId: null,
    generation: 1,
    lease: null,
  } as Attempt & { userId: string };
  const locked = { lastCheckpoint: '' };
  const insert = vi.fn((table: unknown) => ({
    values: (values: Partial<Attempt>) => {
      if (table === workspaces) Object.assign(a, values);
      return { returning: () => [{ attemptId: a.id, state: a.state }] };
    },
  }));
  const db = {
    transaction: (run: (tx: unknown) => Promise<unknown>) => run(db),
    select: () => ({
      from: (table: unknown) => ({
        where: () => {
          if (table === workspaceConsents)
            return { for: () => [{ version: workspaceConsentVersion }] };
          if (table === problemVersions)
            return [{ details: { origin, rastraKind } }];
          if (table === workspaces)
            return {
              limit: () =>
                a.state
                  ? [
                      {
                        attemptId: a.id,
                        state: a.state,
                        problemId: a.problemId,
                      },
                    ]
                  : [],
              for: () => [
                {
                  ...a,
                  lastCheckpoint: locked.lastCheckpoint || a.lastCheckpoint,
                },
              ],
            };
          return [];
        },
      }),
    }),
    insert,
    delete: () => ({ where: vi.fn() }),
    update: () => ({
      set: (values: Partial<Attempt>) => ({
        where: () => {
          Object.assign(a, values);
          return { returning: () => [{ attemptId: a.id, state: a.state }] };
        },
      }),
    }),
  };
  const store = {
    db,
    owned: async () => ({ ...a }),
    update: async (_: unknown, values: Partial<Attempt>) =>
      Object.assign(a, values),
  } as unknown as WorkspaceStore;
  const config = {
    runtime: 'kubernetes',
    runtimeId: 'test',
    ensureEnabled: vi.fn(),
    settings: vi.fn(),
  } as unknown as WorkspaceConfig;
  const files = { finalize: vi.fn(async () => 'submitted'), cleanup: vi.fn() };
  const storage = files as unknown as WorkspaceStorage;
  // 실행기와 게이트웨이를 호출하면 즉시 테스트가 실패한다.
  const gateway = {} as GatewayLink;
  const progress = {
    find: vi.fn(),
    clear: vi.fn(),
  } as unknown as PreparationProgress;
  const events = {
    gaps: async () => [],
    writeIndex: vi.fn(),
  } as unknown as WorkspaceEvents;
  const submission = new WorkspaceSubmission(store, storage, events, gateway);
  const lifecycle = new WorkspaceLifecycle(
    store,
    config,
    {} as TaskRuntime,
    gateway,
    storage,
    submission,
    progress,
  );
  const worker = new WorkspaceWorker(
    config,
    store,
    lifecycle,
    submission,
    storage,
  );
  const service = new WorkspaceService(
    store,
    config,
    gateway,
    storage,
    progress,
  );
  const create = (id = problemId, hold = false) =>
    service.create(a.userId, { problemId: id, hold }, 'create');
  return { a, create, service, insert, worker, files, locked };
}

test.each(['knowledge', 'application', 'professional'])(
  '%s 공개판은 태스크 없이 시작하고 기존 제출 경로를 쓴다',
  async (kind) => {
    const { a, create, service, insert, worker, files } = fixture(kind);
    await create(problemId, true);
    expect(a).toMatchObject({
      state: 'READY',
      provider: 'assessment',
      taskId: null,
      loginReady: true,
    });
    expect(insert).not.toHaveBeenCalledWith(workspaceTasks);
    expect(a.prepareUntil!.getTime()).toBeGreaterThan(Date.now() + loginWindow);
    await service.enter(a.userId, a.id);
    expect(a.prepareUntil!.getTime()).toBeLessThanOrEqual(
      Date.now() + loginWindow,
    );
    await worker.step(a);
    await expect(service.ticket(a.userId, a.id)).rejects.toThrow();
    await expect(
      service.start(a.userId, a.id, { ...start, provider: 'codex' }),
    ).rejects.toThrow();
    await service.start(a.userId, a.id, start);
    const deadline = a.deadlineAt;
    expect(deadline!.getTime() - a.startedAt!.getTime()).toBe(60000);
    expect(a).toMatchObject({
      provider: 'assessment',
      lastValid: 'initial',
      lastCheckpoint: 'initial',
    });
    await worker.step(a);
    await service.leave(a.userId, a.id);
    await service.resume(a.userId, a.id);
    expect(a).toMatchObject({ state: 'RUNNING', deadlineAt: deadline });
    await service.submit(
      a.userId,
      a.id,
      { ...submit, revision: hash('initial') },
      'submit',
    );
    expect(a.state).toBe('SUBMITTING');
    await worker.step(a);
    expect(files.finalize).toHaveBeenCalledWith(expect.anything(), 'initial');
    expect(a).toMatchObject({
      state: 'SUBMITTED',
      fallbackAt: null,
      submissionRef: 'submitted',
    });
    await worker.step(a);
    expect(files.cleanup).toHaveBeenCalledOnce();
    expect(a.cleanedAt).toBeInstanceOf(Date);
  },
);

test.each([
  ['legacy', 'rastra', problemId],
  ['knowledge', 'member', problemId],
  ['professional', 'rastra', 'ordinary'],
])('기존 과제 %s / %s / %s는 실행기를 유지한다', async (kind, origin, id) => {
  const { a, create, insert } = fixture(kind, origin);
  await create(id);
  expect(a.state).toBe('PREPARING');
  expect(insert).toHaveBeenCalledWith(workspaceTasks);
});

test('이미 진행 중인 실행기 응시를 웹 평가로 교체하지 않는다', async () => {
  const { a, create, insert } = fixture();
  Object.assign(a, { problemId, state: 'RUNNING', taskId: 'existing' });
  expect(await create()).toEqual({ attemptId: a.id, state: 'RUNNING' });
  expect(insert).not.toHaveBeenCalledWith(workspaces);
});

test('누락되거나 다른 탭에서 바뀐 버전으로는 제출할 수 없다', async () => {
  const { a, create, service, locked } = fixture();
  await create();
  await service.start(a.userId, a.id, start);
  for (const revision of [undefined, hash('old'), hash('initial')]) {
    if (revision === hash('initial')) locked.lastCheckpoint = 'new';
    await expect(
      service.submit(a.userId, a.id, { ...submit, revision }, 'submit'),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'ANSWER_CONFLICT' },
    });
  }
  expect(a.state).toBe('RUNNING');
});

test('준비 시간 만료는 포기 처리하고, 풀이 시간 만료는 최근 답안으로 자동 제출한다', async () => {
  const ready = fixture();
  await ready.create();
  ready.a.prepareUntil = new Date(0);
  await ready.worker.step(ready.a);
  expect(ready.a.state).toBe('ABANDONED');
  const { a, create, service, worker, files } = fixture();
  await create();
  await service.start(a.userId, a.id, start);
  Object.assign(a, {
    lastCheckpoint: 'latest',
    systemCheckedAt: new Date(0),
    deadlineAt: new Date(0),
  });
  await worker.step(a);
  expect(a.state).toBe('SUBMITTING');
  await worker.step(a);
  expect(files.finalize).toHaveBeenCalledWith(expect.anything(), 'latest');
  expect(a.state).toBe('SUBMITTED');
});
