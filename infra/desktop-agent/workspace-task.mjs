// AWS CLI의 register-task-definition 입력만 생성한다. 기존 태스크와 AWS 계정은 조회하지 않는다.
import { createPublicKey, X509Certificate } from 'node:crypto';
import { isIPv4 } from 'node:net';
const get = (name) => {
  if (!process.env[name]) throw new Error('Missing ' + name);
  return process.env[name];
};
const key = get('RELAY_PUBLIC_KEY').replaceAll('\\n', '\n');
if (
  !key.startsWith('-----BEGIN PUBLIC KEY-----') ||
  createPublicKey(key).asymmetricKeyDetails?.namedCurve !== 'prime256v1'
) {
  throw new Error('Use the ES256 public key only');
}
const origin = new URL(get('INTERNAL_API_ORIGIN'));
if (origin.protocol !== 'https:' || origin.username || origin.password)
  throw new Error('Private API requires HTTPS');
const ca = process.env.INTERNAL_API_CA?.replaceAll('\\n', '\n');
if (ca && (!ca.startsWith('-----BEGIN CERTIFICATE-----') ||
    new X509Certificate(ca).toString().trim() !== ca.trim()))
  throw new Error('Only the public collector certificate is allowed');
const proxy = process.env.WORKSPACE_OUTBOUND_PROXY;
if (proxy) {
  const url = new URL(proxy);
  if (url.origin !== proxy || url.protocol !== 'http:' || !isIPv4(url.hostname) ||
      !/^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/.test(url.hostname))
    throw new Error('Expected a private proxy address without credentials');
}
const volume = (sourceVolume, containerPath, readOnly = false) => ({
  sourceVolume,
  containerPath,
  readOnly,
});
function container(name, extra) {
  const image = get(name.toUpperCase() + '_IMAGE');
  if (!/@sha256:[0-9a-f]{64}$/.test(image))
    throw new Error('Pin image digest for ' + name);
  return {
    name,
    image,
    essential: true,
    linuxParameters: { initProcessEnabled: true },
    ...extra,
  };
}
const definition = {
  family: 'sphinx-personal-practice',
  networkMode: 'awsvpc',
  requiresCompatibilities: ['FARGATE'],
  cpu: '256',
  memory: '512',
  runtimePlatform: {
    operatingSystemFamily: 'LINUX',
    cpuArchitecture: 'X86_64',
  },
  executionRoleArn: get('WORKSPACE_EXECUTION_ROLE'),
  volumes: ['files', 'pty', 'events', 'spool'].map((name) => ({ name })),
  containerDefinitions: [
    container('runner', {
      ...(proxy ? { environment: [{ name: 'WORKSPACE_OUTBOUND_PROXY', value: proxy }] } : {}),
      mountPoints: [
        volume('files', '/workspace'),
        volume('pty', '/run/sphinx'),
      ],
    }),
    container('sidecar', {
      mountPoints: [
        volume('files', '/workspace'),
        volume('events', '/run/collector'),
        volume('spool', '/var/lib/sphinx'),
      ],
      restartPolicy: { enabled: true, restartAttemptPeriod: 60 },
      environment: [
        { name: 'INTERNAL_API_ORIGIN', value: origin.origin },
        ...(ca ? [{ name: 'INTERNAL_API_CA', value: ca }] : []),
      ],
    }),
    container('gateway', {
      mountPoints: [
        volume('pty', '/run/sphinx', true),
        volume('events', '/run/collector', true),
      ],
      environment: [{ name: 'RELAY_PUBLIC_KEY', value: key }],
      readonlyRootFilesystem: true,
      portMappings: [{ containerPort: 8787, protocol: 'tcp' }],
    }),
  ],
};
process.stdout.write(JSON.stringify(definition, null, 2) + '\n');
