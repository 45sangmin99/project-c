import { z } from 'zod';
import type { Task } from './workspace-policy.js';

const image = z.string().regex(/^[a-z0-9][a-z0-9./:_-]+@sha256:[0-9a-f]{64}$/);
const quantity = z.string().regex(/^[1-9][0-9]*(?:m|Mi|Gi)?$/);
const resources = z.object({ cpu: quantity, memory: quantity });
const container = z.object({ image, requests: resources, limits: resources });
const pi = z.strictObject({
  api: z.enum(['openai-completions', 'openai-responses', 'anthropic-messages']),
  // Pi의 models.json에 그대로 들어간다. 주소와 키는 받지 않는다.
  models: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[\w.:/@-]{1,160}$/),
        reasoning: z.boolean().optional(),
        contextWindow: z.int().positive().optional(),
        maxTokens: z.int().positive().optional(),
        // 그림을 받는 모델에만 적는다. 없으면 웹이 이미지 붙이기를 숨긴다.
        input: z.array(z.enum(['text', 'image'])).optional(),
      }),
    )
    .min(1)
    .max(8),
  approval: z.enum(['ask', 'auto']).default('ask'),
});
const provider = z.enum([
  'raon',
  'antigravity',
  'codex',
  'claude',
  'pi',
  'choice',
]);
/** 정한 계정에만 다른 실행 이미지와 AI를 준다. 나머지 응시는 기본 설정을 쓴다. */
export const podPilot = z.strictObject({
  users: z.array(z.uuid()).min(1).max(100),
  provider,
  runner: container,
  pi: pi.optional(),
  sidecar: container.optional(),
  gateway: container.optional(),
});
export const podSettings = z.strictObject({
  trial: z.literal(true).optional(),
  namespace: z
    .string()
    .max(63)
    .regex(/^sphinx-attempts-[a-z0-9-]*[a-z0-9]$/),
  // 배포 검사는 계약 패키지 빌드 전에도 이 파일을 직접 불러온다.
  provider,
  pi: pi.optional(),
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
    ...(spec.trial ? { 'sphinx.run/trial': 'true' } : {}),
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
                periodSeconds: 1,
                failureThreshold: 6,
              },
            },
            {
              ...base('runner'),
              env: [
                env('WORKSPACE_PROVIDER', spec.provider),
                ...(spec.trial ? [env('WORKSPACE_TRIAL', 'true')] : []),
                ...(spec.pi
                  ? [env('WORKSPACE_PI', JSON.stringify(spec.pi))]
                  : []),
              ],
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
