import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { z } from 'zod';
import type { KubernetesApi } from './kube-client.js';
import { WorkspaceConfig } from './workspace-config.js';
import type { Task } from './workspace-policy.js';

export function fixture(role: 'worker' | 'api' | 'relay' = 'worker') {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const container = {
    image: 'example.test/runner@sha256:' + 'b'.repeat(64),
    requests: { cpu: '100m', memory: '128Mi' },
    limits: { cpu: '500m', memory: '256Mi' },
  };
  const spec = {
    namespace: 'sphinx-attempts-dev',
    provider: 'choice',
    gateway: container,
    runner: container,
    sidecar: container,
  };
  for (const [key, value] of Object.entries({
    WORKSPACE_RUNTIME: 'kubernetes',
    WORKSPACE_ENVIRONMENT: 'dev',
    WORKSPACE_ROLE: role,
    WORKSPACE_RUNTIME_ID: 'integration-check',
    WORKSPACE_INTERNAL_ORIGIN: 'https://collector.dev.svc:4443',
    WORKSPACE_INTERNAL_CA: '-----BEGIN CERTIFICATE-----',
    WORKSPACES_ENABLED: 'true',
    WORKSPACE_PRIVATE_BUCKET: 'private',
    WORKSPACE_POD_SPEC: JSON.stringify(spec),
    WORKSPACE_SIGNING_KEY: privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    WORKSPACE_PROBLEMS: JSON.stringify({
      'test-case': {
        durationSeconds: 7200,
        materialsKey: 'practice-materials/test-case/v1.json',
      },
    }),
  }))
    vi.stubEnv(key, value);
  vi.stubEnv('WORKSPACE_REDIS_URL', undefined);
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', undefined);
  const config = new WorkspaceConfig();
  const task: Task = {
    launchId: randomUUID(),
    attemptId: randomUUID(),
    generation: 1,
    podSpec: spec,
    cluster: null,
    definition: null,
    securityGroup: null,
    subnet: null,
    internalIp: null,
    taskId: null,
    stage: null,
    ready: false,
    createdAt: new Date(),
    requestedAt: null,
    closedAt: null,
  };
  return { config, task };
}
const header = z.object({
  metadata: z.object({
    name: z.string(),
    labels: z.record(z.string(), z.string()),
  }),
});
export class TestCluster implements KubernetesApi {
  assignments = new Map<string, z.infer<typeof header>['metadata']>();
  uid = randomUUID();
  jobUid = randomUUID();
  scheduled = true;
  ready = true;
  available = true;
  owner = this.jobUid;
  created = 0;
  secrets = 0;
  deletes = 0;
  async send(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown) {
    if (!this.available) throw new Error('control plane unavailable');
    if (method === 'POST') {
      if (path.endsWith('/secrets')) {
        this.secrets++;
        return { code: this.secrets === 1 ? 201 : 409, data: null };
      }
      const { metadata } = header.parse(body);
      if (this.assignments.has(metadata.name)) return { code: 409, data: null };
      this.created++;
      this.assignments.set(metadata.name, metadata);
      return {
        code: 201,
        data: { metadata: { ...metadata, uid: this.jobUid } },
      };
    }
    if (path.includes('pods?')) {
      const label = decodeURIComponent(path).split('=').at(-1);
      const m = this.assignments.get('attempt-' + label);
      return {
        code: 200,
        data: {
          items: !m
            ? []
            : [
                {
                  metadata: {
                    ...m,
                    uid: this.uid,
                    ownerReferences: [
                      { uid: this.owner, kind: 'Job', controller: true },
                    ],
                  },
                  status: {
                    phase: this.ready ? 'Running' : 'Pending',
                    podIP: '10.88.43.18',
                    conditions: [
                      {
                        type: 'PodScheduled',
                        status: this.scheduled ? 'True' : 'False',
                      },
                      { type: 'Ready', status: this.ready ? 'True' : 'False' },
                    ],
                    containerStatuses: ['gateway', 'sidecar', 'runner'].map(
                      (name) => ({ name, ready: this.ready, state: {} }),
                    ),
                  },
                },
              ],
        },
      };
    }
    const name = path.split('/').at(-1) ?? '';
    const m = this.assignments.get(name);
    if (!m) return { code: 404, data: null };
    if (method === 'DELETE') {
      this.deletes++;
      this.assignments.delete(name);
      return { code: 202, data: null };
    }
    return { code: 200, data: { metadata: { ...m, uid: this.jobUid } } };
  }
}
