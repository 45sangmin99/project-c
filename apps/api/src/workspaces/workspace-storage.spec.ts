import { createHash } from 'node:crypto';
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
