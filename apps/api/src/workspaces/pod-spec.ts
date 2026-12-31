import { z } from 'zod';
import type { Task } from './workspace-policy.js';

const image = z.string().regex(/^[a-z0-9][a-z0-9./:_-]+@sha256:[0-9a-f]{64}$/);
const quantity = z.string().regex(/^[1-9][0-9]*(?:m|Mi|Gi)?$/);
const resources = z.object({ cpu: quantity, memory: quantity });
const container = z.object({ image, requests: resources, limits: resources });
export const podSettings = z.strictObject({
  namespace: z
    .string()
    .max(63)
    .regex(/^sphinx-attempts-[a-z0-9-]*[a-z0-9]$/),
  // 배포 검사는 계약 패키지 빌드 전에도 이 파일을 직접 불러온다.
  provider: z.enum(['raon', 'antigravity', 'codex', 'claude', 'choice']),
  gateway: container,
  runner: container,
  sidecar: container,
});
export type PodSettings = z.infer<typeof podSettings>;
export function nameOf(task: Task): string {
  return 'attempt-' + z.uuid().parse(task.launchId);
}
export function createJob(
  task: Task,
  publicKey: string,
  apiOrigin: string,
  ca: string,
) {
  const name = nameOf(task);
  const spec = podSettings.parse(task.podSpec);
  const origin = new URL(apiOrigin);
  if (
    origin.protocol !== 'https:' ||
    origin.origin !== apiOrigin ||
    !ca.includes('BEGIN CERTIFICATE')
  )
    throw new Error('Invalid internal endpoint');
  const labels = {
    'app.kubernetes.io/name': 'workspace',
    'sphinx.run/launch': task.launchId,
    'sphinx.run/attempt': task.attemptId,
    'sphinx.run/generation': String(task.generation),
  };
  // 한 sandbox 안에서 여러 컨테이너가 사용하는 볼륨만 공유한다.
  // gVisor가 별도 tmpfs를 만들면 Gateway가 두 Unix 소켓을 찾지 못한다.
  const shared = ['work', 'runner-link', 'collector-link'];
  const volumes = [...shared, 'journal'].map((name) => ({
    name,
    emptyDir: {},
  }));
  const mounts: Record<string, string> = {};
  for (const volume of shared) {
    const hint = 'dev.gvisor.spec.mount.' + volume;
    mounts[hint + '.share'] = 'pod';
    mounts[hint + '.type'] = 'tmpfs';
    mounts[hint + '.options'] = 'rw,rprivate';
  }
  const mount = (name: string, mountPath: string, readOnly = false) => ({
    name,
    mountPath,
    readOnly,
  });
  const env = (name: string, value: string) => ({ name, value });
  const assignment = [
    env('ATTEMPT_ID', task.attemptId),
    env('GENERATION', String(task.generation)),
    { name: 'POD_UID', valueFrom: { fieldRef: { fieldPath: 'metadata.uid' } } },
  ];
  const base = (role: 'gateway' | 'sidecar' | 'runner') => {
    const { image, requests, limits } = spec[role];
    return {
      name: role,
      image,
      resources: { requests, limits },
      imagePullPolicy: 'IfNotPresent',
      securityContext: {
        allowPrivilegeEscalation: false,
        privileged: false,
        capabilities: {
          drop: ['ALL'],
          add:
            role === 'gateway'
              ? []
              : role === 'runner'
                ? [
                    'CHOWN',
                    'FOWNER',
                    'DAC_OVERRIDE',
                    'SETUID',
                    'SETGID',
                    'KILL',
                  ]
                : ['CHOWN', 'FOWNER', 'DAC_OVERRIDE'],
        },
        readOnlyRootFilesystem: role !== 'runner',
        runAsUser: role === 'gateway' ? 10001 : 0,
        runAsGroup: role === 'gateway' ? 10000 : 0,
      },
    };
  };
  return {
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: { name, namespace: spec.namespace, labels },
    spec: {
      backoffLimit: 0,
      completions: 1,
      parallelism: 1,
      podReplacementPolicy: 'Failed',
      template: {
        metadata: {
          labels,
          annotations: {
            ...mounts,
            'karpenter.sh/do-not-disrupt': 'true',
            'cluster-autoscaler.kubernetes.io/safe-to-evict': 'false',
          },
        },
        spec: {
          runtimeClassName: 'gvisor',
          serviceAccountName: 'workspace',
          automountServiceAccountToken: false,
          restartPolicy: 'Never',
          enableServiceLinks: false,
          shareProcessNamespace: false,
          terminationGracePeriodSeconds: 15,
          securityContext: { seccompProfile: { type: 'RuntimeDefault' } },
          nodeSelector: { 'sphinx.run/pool': 'attempts' },
          tolerations: [
            {
              key: 'sphinx.run/attempt',
              value: 'true',
              effect: 'NoSchedule',
              operator: 'Equal',
            },
          ],
          volumes,
          containers: [
            {
              ...base('gateway'),
              env: [...assignment, env('RELAY_PUBLIC_KEY', publicKey)],
              volumeMounts: [
                mount('runner-link', '/run/sphinx', true),
                mount('collector-link', '/run/collector', true),
              ],
              ports: [{ name: 'gateway', containerPort: 8787 }],
              readinessProbe: {
                tcpSocket: { port: 8787 },
                periodSeconds: 2,
                failureThreshold: 3,
              },
            },
            {
              ...base('runner'),
              env: [env('WORKSPACE_PROVIDER', spec.provider)],
              volumeMounts: [
                mount('work', '/workspace'),
                mount('runner-link', '/run/sphinx'),
              ],
            },
            {
              ...base('sidecar'),
              env: [
                ...assignment,
                env('INTERNAL_API_ORIGIN', apiOrigin),
                env('INTERNAL_API_CA', ca),
                {
                  name: 'COLLECTOR_TOKEN',
                  valueFrom: { secretKeyRef: { name, key: 'token' } },
                },
              ],
              volumeMounts: [
                mount('work', '/workspace'),
                mount('collector-link', '/run/collector'),
                mount('journal', '/var/lib/sphinx'),
              ],
            },
          ],
        },
      },
    },
  };
}
