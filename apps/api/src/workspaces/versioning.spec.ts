import { randomUUID } from 'node:crypto';
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutBucketVersioningCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { expect, test, vi } from 'vitest';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceStorage, prefix } from './workspace-storage.js';
import type { Attempt } from './workspace-policy.js';

// 명시적으로 로컬 RustFS가 선택된 경우에만 임시 버킷을 만든다.
const local = 'http://127.0.0.1:9190';
test.skipIf(process.env.EKS_STORAGE_CHECK !== 'local')(
  '포기와 미완료는 S3 이전 버전까지 지우고 제출본과 다른 응시의 버전은 보호한다',
  async () => {
    const Bucket = 'check-' + randomUUID();
    for (const [key, value] of Object.entries({
      AWS_ENDPOINT_URL_S3: local,
      AWS_ACCESS_KEY_ID: 'local',
      AWS_SECRET_ACCESS_KEY: 'localsecret',
      AWS_REGION: 'us-east-1',
      WORKSPACE_RUNTIME: 'kubernetes',
      WORKSPACE_PRIVATE_BUCKET: Bucket,
    }))
      vi.stubEnv(key, value);
    const client = new S3Client({
      region: 'us-east-1',
      endpoint: local,
      forcePathStyle: true,
    });
    const storage = new WorkspaceStorage(new WorkspaceConfig());
    const one = { id: randomUUID(), state: 'SUBMITTED' } as Attempt;
    const two = { id: randomUUID(), state: 'ABANDONED' } as Attempt;
    const list = async (a: Attempt) =>
      (
        await client.send(
          new ListObjectVersionsCommand({ Bucket, Prefix: prefix(a.id) }),
        )
      ).Versions ?? [];
    try {
      await client.send(new CreateBucketCommand({ Bucket }));
      await client.send(
        new PutBucketVersioningCommand({
          Bucket,
          VersioningConfiguration: { Status: 'Enabled' },
        }),
      );
      for (const attempt of [one, two]) {
        for (const kind of [
          'backup/objects/test',
          'submissions/kept',
          'logs/batch',
        ]) {
          for (const version of ['first', 'second'])
            await storage.put(prefix(attempt.id) + kind, Buffer.from(version));
        }
      }
      expect(await list(two)).toHaveLength(6);
      await storage.cleanup(one);
      expect(await list(one)).toHaveLength(4);
      expect(await list(two)).toHaveLength(6);
      await storage.cleanup(two);
      await storage.cleanup(two);
      expect(await list(two)).toHaveLength(0);
      const meta = await client.send(
        new HeadObjectCommand({
          Bucket,
          Key: prefix(one.id) + 'submissions/kept',
        }),
      );
      expect(meta.ContentLength).toBe(6);
      await storage.cleanup({ ...one, state: 'INCOMPLETE' });
      expect(await list(one)).toHaveLength(0);
      await client.send(new DeleteBucketCommand({ Bucket }));
    } finally {
      storage.onApplicationShutdown();
      client.destroy();
      vi.unstubAllEnvs();
    }
  },
  60000,
);
