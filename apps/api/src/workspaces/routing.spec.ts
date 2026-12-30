import { randomUUID } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { WorkspaceConfig } from './workspace-config.js';
import { TaskRuntime } from './task-runtime.js';
import type { Attempt } from './workspace-policy.js';
import { fixture } from './pod.fixture.js';
const cache = vi.hoisted(() => new Map<string, string>());
const redis = vi.hoisted(() => ({
  isOpen: true,
  isReady: true,
  on: vi.fn(),
  destroy: vi.fn(),
  get: vi.fn(async (k: string) => cache.get(k)),
  set: vi.fn(async (k: string, v: string) => {
    cache.set(k, v);
  }),
  del: vi.fn(async (k: string) => cache.delete(k)),
}));
vi.mock('redis', () => ({ createClient: () => redis }));
afterEach(() => {
  cache.clear();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
test('두 중계가 현재 주소를 공유하며 캐시 손상, 장애, 세대 변경 때마다 DB로 복귀한다', async () => {
  const { task } = fixture('relay');
  vi.stubEnv('WORKSPACE_REDIS_URL', 'redis://local');
  const config = new WorkspaceConfig();
  task.ready = true;
  task.internalIp = '10.88.32.8';
  task.taskId = randomUUID();
  const attempt = {
    id: task.attemptId,
    generation: 1,
    taskId: task.taskId,
    runtime: 'kubernetes',
    runtimeId: config.runtimeId,
  } as Attempt;
  const a = new TaskRuntime(config),
    b = new TaskRuntime(config);
  const assignment = vi.fn(async () => task);
  const route = await a.resolve(attempt, assignment);
  expect(assignment).toHaveBeenCalledTimes(1);
  expect(await b.resolve(attempt, assignment)).toEqual(route);
  expect(assignment).toHaveBeenCalledTimes(1);
  for (const [key, data] of cache)
    cache.set(key, data.replace('10.88.32.8', '10.88.32.9'));
  expect(await b.resolve(attempt, assignment)).toEqual(route);
  expect(assignment).toHaveBeenCalledTimes(2);
  redis.get.mockRejectedValueOnce(new Error('offline'));
  expect(await b.resolve(attempt, assignment)).toEqual(route);
  expect(assignment).toHaveBeenCalledTimes(3);
  task.generation = 2;
  task.taskId = randomUUID();
  task.internalIp = '10.88.35.4';
  const next = { ...attempt, generation: 2, taskId: task.taskId };
  await expect(a.resolve(next, assignment)).resolves.toMatchObject({
    ip: task.internalIp,
  });
  expect(assignment).toHaveBeenCalledTimes(4);
  await b.invalidate(task);
  task.ready = false;
  await expect(a.resolve(next, assignment)).rejects.toThrow();
  expect(cache.size).toBe(0);
  a.onApplicationShutdown();
  b.onApplicationShutdown();
});
