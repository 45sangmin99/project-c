import { createHash, randomUUID } from 'node:crypto';
import { S3Client } from '@aws-sdk/client-s3';
import { fixture } from './pod.fixture.js';
import { expect, test, vi } from 'vitest';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceStorage } from './workspace-storage.js';

test('백업 PUT은 S3가 검증할 SHA-256을 헤더에 서명하고 URL로 옮기지 않는다', async () => {
  vi.stubEnv('WORKSPACE_PRIVATE_BUCKET', 'practice-local-test');
  vi.stubEnv('AWS_PROFILE', undefined);
  vi.stubEnv('AWS_ACCESS_KEY_ID', 'local-testing');
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'local-testing');
  vi.stubEnv('AWS_SESSION_TOKEN', undefined);
  const storage = new WorkspaceStorage(new WorkspaceConfig());
  try {
    const digest = createHash('sha256').update('PROBLEM.md').digest('hex');
    const urls = await storage.uploads('test-attempt', [digest]);
    const url = new URL(urls[digest]);
    expect(url.searchParams.get('X-Amz-SignedHeaders')?.split(';')).toContain(
      'x-amz-checksum-sha256',
    );
    expect(url.searchParams.has('x-amz-checksum-sha256')).toBe(false);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
  } finally {
    storage.onApplicationShutdown();
    vi.unstubAllEnvs();
  }
});

test('개발 API만 확인된 이전 응시의 제출본과 기록을 기존 저장소에서 읽는다', async () => {
  vi.stubEnv('WORKSPACE_LEGACY_BUCKET', 'old-dev');
  const { config } = fixture('api');
  const storage = new WorkspaceStorage(config);
  const send = vi
    .spyOn(S3Client.prototype, 'send')
    .mockRejectedValue(new Error('mock'));
  const id = randomUUID();
  const legacy = { id, runtime: 'ecs' } as const;
  const current = { id, runtime: 'kubernetes' } as const;
  const key = 'workspaces/' + id + '/submissions/example/manifest.json';
  const log = 'workspaces/' + id + '/logs/1.json.gz';
  try {
    await expect(storage.manifest(key, legacy)).rejects.toThrow('mock');
    await expect(storage.readBatch(log, legacy)).rejects.toThrow('mock');
    await expect(storage.get(key, current)).rejects.toThrow('mock');
    await expect(storage.get(key)).rejects.toThrow('mock');
    await expect(storage.put(key, Buffer.from('test'))).rejects.toThrow('mock');
    await expect(
      storage.get(log, { ...legacy, id: randomUUID() }),
    ).rejects.toThrow();
    await expect(storage.get('proctoring/test', legacy)).rejects.toThrow();
    expect(send.mock.calls.map(([command]) => command.input)).toMatchObject([
      { Bucket: 'old-dev', Key: key },
      { Bucket: 'old-dev', Key: log },
      { Bucket: config.bucket, Key: key },
      { Bucket: config.bucket, Key: key },
      { Bucket: config.bucket, Key: key },
    ]);
  } finally {
    storage.onApplicationShutdown();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  }
});
