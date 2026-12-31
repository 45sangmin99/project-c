import { randomUUID } from 'node:crypto';
import { ECSClient } from '@aws-sdk/client-ecs';
import { afterEach, expect, test, vi } from 'vitest';
import { ClusterClient } from './kube-client.js';
import { PodRuntime } from './pod-runtime.js';
import { createJob, podSettings } from './pod-spec.js';
import { fixture, TestCluster } from './pod.fixture.js';
import { TaskRuntime } from './task-runtime.js';
import type { Attempt } from './workspace-policy.js';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test('세 컨테이너에 전용 런타임을 쓰고 수집용 Secret은 Sidecar만 읽는다', () => {
  const { task, config } = fixture();
  const job = createJob(
    task,
    'public',
    config.internalOrigin,
    config.internalCA,
  );
  const { annotations } = job.spec.template.metadata;
  for (const volume of ['work', 'runner-link', 'collector-link']) {
    const hint = 'dev.gvisor.spec.mount.' + volume;
    expect(annotations).toMatchObject({
      [hint + '.share']: 'pod',
      [hint + '.type']: 'tmpfs',
      [hint + '.options']: 'rw,rprivate',
    });
  }
  expect(annotations).not.toHaveProperty([
    'dev.gvisor.spec.mount.journal.share',
  ]);
  const pod = job.spec.template.spec;
  expect(pod).toMatchObject({
    runtimeClassName: 'gvisor',
    automountServiceAccountToken: false,
    restartPolicy: 'Never',
    shareProcessNamespace: false,
  });
  expect(pod.containers.map((c) => c.name)).toEqual([
    'gateway',
    'runner',
    'sidecar',
  ]);
  expect(
    pod.containers
      .filter((c) => JSON.stringify(c.env).includes('secretKeyRef'))
      .map((c) => c.name),
  ).toEqual(['sidecar']);
  expect(JSON.stringify(pod.containers[1])).not.toMatch(
    /POD_UID|TOKEN|collector|KEY/,
  );
  expect(JSON.stringify(pod)).not.toContain('PRIVATE KEY');
  expect(pod.containers[0]).toMatchObject({
    name: 'gateway',
    readinessProbe: { periodSeconds: 1, failureThreshold: 6 },
  });
  expect(
    podSettings.safeParse({ ...task.podSpec, namespace: 'default' }).success,
  ).toBe(false);
  expect(() => createJob(task, 'public', 'http://api', '')).toThrow();
});
test('새 Job은 생성 응답의 UID를 쓰고 늦게 보이는 Pod만 한 번 더 확인한다', async () => {
  const { config, task } = fixture();
  const cluster = new TestCluster();
  const calls: string[] = [];
  let visible = false;
  const runtime = new PodRuntime(config, {
    async send(method, path, body) {
      calls.push(method + ' ' + path.split('?')[0].split('/').at(-1));
      if (path.includes('/pods?') && !visible) {
        visible = true;
        return { code: 200, data: { items: [] } };
      }
      return cluster.send(method, path, body);
    },
  });
  expect(await runtime.launch(task)).toBe(cluster.uid);
  expect(calls).toEqual(['POST jobs', 'POST secrets', 'GET pods', 'GET pods']);
  expect(cluster.created).toBe(1);
  expect(cluster.secrets).toBe(1);
});
test('생성 응답의 세대가 다르면 수집용 Secret을 만들지 않는다', async () => {
  const { config, task } = fixture();
  const cluster = new TestCluster();
  const runtime = new PodRuntime(config, {
    async send(method, path, body) {
      const res = await cluster.send(method, path, body);
      if (method === 'POST' && path.endsWith('/jobs')) {
        return {
          code: 201,
          data: {
            metadata: {
              uid: cluster.jobUid,
              name: 'attempt-' + task.launchId,
              labels: {
                'sphinx.run/launch': task.launchId,
                'sphinx.run/attempt': task.attemptId,
                'sphinx.run/generation': String(task.generation + 1),
              },
            },
          },
        };
      }
      return res;
    },
  });
  await expect(runtime.launch(task)).rejects.toThrow();
  expect(cluster.secrets).toBe(0);
});
test('응답 유실 재시도, 준비 상태, 소유권 충돌 및 실제 회수 확인', async () => {
  const { config, task } = fixture();
  const cluster = new TestCluster();
  const runtime = new PodRuntime(config, cluster);
  expect(await runtime.launch(task)).toBe(cluster.uid);
  task.taskId = await runtime.launch(task);
  expect(cluster.created).toBe(1);
  expect(await runtime.describe(task)).toMatchObject({
    state: 'ready',
    route: { taskId: cluster.uid, ip: '10.88.43.18' },
  });
  cluster.ready = false;
  expect(await runtime.describe(task)).toEqual({
    state: 'pending',
    stage: 'downloading',
  });
  cluster.scheduled = false;
  expect(await runtime.describe(task)).toEqual({
    state: 'pending',
    stage: 'placing',
  });
  cluster.owner = randomUUID();
  await expect(runtime.stop(task)).rejects.toThrow();
  expect(cluster.deletes).toBe(0);
  cluster.owner = cluster.jobUid;
  await expect(runtime.stop(task)).rejects.toThrow();
  cluster.available = false;
  await expect(runtime.stop(task)).rejects.toThrow();
  cluster.available = true;
  await runtime.stop(task);
  await runtime.stop(task);
  expect(cluster.deletes).toBe(1);
  expect(await runtime.describe(task)).toEqual({ state: 'stopped' });
});
test.each(['relay', 'api'] as const)(
  '%s는 실행기를 생성·조회할 수 없고 현재 DB 배정만 사용한다',
  async (role) => {
    const ecs = vi.spyOn(ECSClient.prototype, 'send');
    const api = vi.spyOn(ClusterClient.prototype, 'send');
    const { config, task } = fixture(role);
    task.ready = true;
    task.internalIp = '10.88.43.18';
    task.taskId = randomUUID();
    const a = {
      id: task.attemptId,
      generation: 1,
      taskId: task.taskId,
      runtime: 'kubernetes',
      runtimeId: config.runtimeId,
    } as Attempt;
    const runtime = new TaskRuntime(config);
    await expect(runtime.launch(task)).rejects.toThrow();
    await expect(runtime.describe(task)).rejects.toThrow();
    await expect(runtime.stop(task)).rejects.toThrow();
    expect(await runtime.resolve(a, task)).toMatchObject({
      ip: task.internalIp,
    });
    for (const stale of [
      { taskId: randomUUID() },
      { generation: 2 },
      { internalIp: '1.1.1.1' },
      { closedAt: new Date() },
      { ready: false },
    ]) {
      await expect(runtime.resolve(a, { ...task, ...stale })).rejects.toThrow();
    }
    expect(ecs).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
    runtime.onApplicationShutdown();
  },
);
