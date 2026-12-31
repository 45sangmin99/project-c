import { createPublicKey } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import { collectorCredential } from './collector-credential.js';
import { ClusterClient, type KubernetesApi } from './kube-client.js';
import { createJob, nameOf, podSettings } from './pod-spec.js';
import { route, type RuntimeState } from './runtime-state.js';
import type { WorkspaceConfig } from './workspace-config.js';
import { type Task, fail } from './workspace-policy.js';

const metadata = z.object({
  uid: z.uuid(),
  name: z.string(),
  labels: z.record(z.string(), z.string()),
  deletionTimestamp: z.string().nullish(),
});
const job = z.object({ metadata });
const pod = z.object({
  metadata: metadata.extend({
    ownerReferences: z.array(
      z.object({
        uid: z.string(),
        kind: z.string(),
        controller: z.boolean().optional(),
      }),
    ),
  }),
  status: z
    .object({
      phase: z.string().optional(),
      podIP: z.string().optional(),
      conditions: z
        .array(z.object({ type: z.string(), status: z.string() }))
        .default([]),
      containerStatuses: z
        .array(
          z.object({
            name: z.string(),
            ready: z.boolean(),
            state: z.object({ terminated: z.unknown().optional() }),
          }),
        )
        .default([]),
    })
    .default({ conditions: [], containerStatuses: [] }),
});
const listing = z.object({ items: z.array(pod) });
function paths(t: Task) {
  const namespace = podSettings.parse(t.podSpec).namespace;
  const name = nameOf(t);
  const jobs = '/apis/batch/v1/namespaces/' + namespace + '/jobs';
  const core = '/api/v1/namespaces/' + namespace;
  return {
    namespace,
    name,
    jobs,
    job: jobs + '/' + name,
    secrets: core + '/secrets',
    pods:
      core +
      '/pods?labelSelector=' +
      encodeURIComponent('sphinx.run/launch=' + t.launchId),
  };
}
function conflict(): never {
  return fail('ASSIGNMENT', '실행 요청과 일치하지 않는 배정입니다.', 503);
}
function verify(t: Task, labels: Record<string, string>) {
  if (
    labels['sphinx.run/launch'] !== t.launchId ||
    labels['sphinx.run/attempt'] !== t.attemptId ||
    labels['sphinx.run/generation'] !== String(t.generation)
  )
    conflict();
}
function expectCode(code: number, ...allowed: number[]) {
  if (!allowed.includes(code)) throw new Error('Kubernetes HTTP ' + code);
}

// 단일 실행 Job이 Pod와 수집용 Secret의 소유자다. 재시도와 배정 세대 변경은 Worker만 결정한다.
export class PodRuntime {
  constructor(
    private readonly config: WorkspaceConfig,
    private readonly api: KubernetesApi = new ClusterClient(),
  ) {
    if (config.role !== 'worker')
      throw new Error('Only Worker can manage assignments');
  }
  private async job(t: Task) {
    const path = paths(t);
    const { code, data } = await this.api.send('GET', path.job);
    if (code === 404) return null;
    expectCode(code, 200);
    return this.owner(t, data);
  }
  private owner(t: Task, data: unknown) {
    const { metadata } = job.parse(data);
    if (metadata.name !== nameOf(t)) conflict();
    verify(t, metadata.labels);
    return metadata;
  }
  private async pod(t: Task, uid?: string) {
    const { code, data } = await this.api.send('GET', paths(t).pods);
    expectCode(code, 200);
    const { items } = listing.parse(data);
    if (items.length > 1) conflict();
    const current = items.at(0);
    if (!current) return null;
    verify(t, current.metadata.labels);
    const owner = current.metadata.ownerReferences.find(
      (r) => r.controller && r.kind === 'Job',
    );
    if (!owner || (uid && owner.uid !== uid)) conflict();
    return current;
  }
  async launch(t: Task) {
    const path = paths(t);
    // 신규 배정은 이름이 고정된 Job을 바로 만든다. 응답 유실·경합 시에는
    // 기존 Job을 조회해서 이름, 응시, 세대, 실행 ID를 다시 검증한다.
    let owner = t.requestedAt ? await this.job(t) : null;
    if (!owner) {
      const key = createPublicKey(this.config.signingKey)
        .export({ type: 'spki', format: 'pem' })
        .toString();
      const body = createJob(
        t,
        key,
        this.config.internalOrigin,
        this.config.internalCA,
      );
      const { code, data } = await this.api.send('POST', path.jobs, body);
      expectCode(code, 201, 409);
      owner = code === 201 && data ? this.owner(t, data) : await this.job(t);
    }
    if (!owner || owner.deletionTimestamp) return null;
    const result = await this.api.send('POST', path.secrets, {
      apiVersion: 'v1',
      kind: 'Secret',
      immutable: true,
      metadata: {
        name: path.name,
        namespace: path.namespace,
        labels: owner.labels,
        ownerReferences: [
          {
            apiVersion: 'batch/v1',
            kind: 'Job',
            name: path.name,
            uid: owner.uid,
          },
        ],
      },
      stringData: {
        token: collectorCredential(
          this.config.signingKey,
          t.attemptId,
          t.generation,
        ),
      },
    });
    // Secret 조회 권한이 없다. 충돌 시에도 올바른 자격으로 첫 heartbeat가 도착해야 READY가 된다.
    expectCode(result.code, 201, 409);
    const assigned = await this.pod(t, owner.uid);
    if (assigned) return assigned.metadata.uid;
    // Job 직후 Pod가 아직 보이지 않으면 다음 작업 주기까지 기다리기 전에
    // 한 번만 재조회한다. Secret과 Job은 다시 만들지 않는다.
    await wait(120);
    return (await this.pod(t, owner.uid))?.metadata.uid ?? null;
  }
  async findRequested(t: Task) {
    return (await this.pod(t))?.metadata.uid ?? null;
  }
  async describe(t: Task): Promise<RuntimeState> {
    const p = await this.pod(t);
    if (
      !p ||
      p.metadata.uid !== t.taskId ||
      p.metadata.deletionTimestamp ||
      ['Failed', 'Succeeded'].includes(p.status.phase ?? '')
    )
      return { state: 'stopped' };
    const states = p.status.containerStatuses;
    const dead = states.find((s) => s.state.terminated);
    if (dead)
      return dead.name === 'sidecar'
        ? { state: 'collector-stopped' }
        : { state: 'stopped' };
    const condition = (type: string) =>
      p.status.conditions.some((c) => c.type === type && c.status === 'True');
    if (
      !condition('Ready') ||
      p.status.phase !== 'Running' ||
      !['gateway', 'runner', 'sidecar'].every((name) =>
        states.some((s) => s.name === name && s.ready),
      )
    )
      return {
        state: 'pending',
        stage: condition('PodScheduled') ? 'downloading' : 'placing',
      };
    return {
      state: 'ready',
      route: route.parse({
        ip: p.status.podIP,
        generation: t.generation,
        taskId: p.metadata.uid,
      }),
    };
  }
  async stop(t: Task) {
    const owner = await this.job(t);
    const p = await this.pod(t, owner?.uid);
    if (t.taskId && p && p.metadata.uid !== t.taskId) conflict();
    if (owner && !owner.deletionTimestamp) {
      const { code } = await this.api.send('DELETE', paths(t).job, {
        kind: 'DeleteOptions',
        apiVersion: 'v1',
        propagationPolicy: 'Foreground',
        preconditions: { uid: owner.uid },
      });
      expectCode(code, 200, 202, 404);
    }
    // 다음 조정 주기에서 실제 소멸을 확인한 뒤에만 자리를 반납한다.
    if (owner || p)
      fail('DRAINING', '실행 환경 종료를 확인하고 있습니다.', 503);
  }
}
