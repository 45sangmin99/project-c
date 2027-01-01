import { protectedPath } from '@project-c/contracts/observation';
import { gzip, gunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  ListObjectVersionsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import {
  workspaceBatch,
  workspaceManifest,
  type WorkspaceBatch,
  type WorkspaceManifest,
} from '@project-c/contracts';
import { resolveMaterial } from '../catalog/material-bundle.js';
import { WorkspaceConfig } from './workspace-config.js';
import { type Attempt, fail, hash, required } from './workspace-policy.js';

const compress = promisify(gzip);
const decompress = promisify(gunzip);
const checksum = (hex: string) => Buffer.from(hex, 'hex').toString('base64');
type Entry = WorkspaceManifest['files'][number];
type SavedAttempt = Pick<Attempt, 'id'>;

export function prefix(id: string): string {
  return 'workspaces/' + id + '/';
}
export function objectKey(root: string, sha: string): string {
  return root + 'objects/' + sha;
}
export function backup(id: string): string {
  return prefix(id) + 'backup/';
}
export function submitted(w: Attempt): string {
  return prefix(w.id) + 'submissions/' + required(w.submissionId) + '/';
}
/** 응시자의 파일만 고른다. .sphinx/에는 작업 공간이 저장소를 되살리려고 함께 저장한 묶음이 있다. */
export function visibleFiles(
  manifest: WorkspaceManifest,
): WorkspaceManifest['files'] {
  return manifest.files.filter(({ path }) => !path.startsWith('.sphinx/'));
}
export function sizeOf(manifest: WorkspaceManifest): number {
  return manifest.files.reduce((s, f) => s + f.size, 0);
}
export function safeFile(f: Entry): boolean {
  return f.size <= 100 * 1024 * 1024 && !protectedPath(f.path);
}
async function each<T>(
  items: T[],
  fn: (item: T) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < items.length; i += 12)
    await Promise.all(items.slice(i, i + 12).map(fn));
}

@Injectable()
export class WorkspaceStorage implements OnApplicationShutdown {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly versioned: boolean;
  private readonly publicMaterials =
    process.env.WORKSPACE_SHARED_MATERIALS_BUCKET;
  private readBucket(key: string, attempt?: SavedAttempt) {
    // 이 경로를 호출하는 쪽이 확인한 응시와 같은 폴더의 제출물·행동 로그만 읽는다.
    if (attempt) {
      const root = prefix(attempt.id);
      if (
        !key.startsWith(root + 'submissions/') &&
        !key.startsWith(root + 'logs/')
      ) {
        fail('FORBIDDEN', '응시의 파일 경로가 일치하지 않습니다.', 403);
      }
    }
    if (
      this.versioned &&
      /^practice-materials\/[A-Za-z0-9_-]+\/shared\//.test(key)
    ) {
      if (!this.publicMaterials)
        fail('CONFIG', '공유 초기 파일 저장소가 없습니다.', 503);
      return this.publicMaterials;
    }
    return this.bucket;
  }
  constructor(config: WorkspaceConfig) {
    this.versioned = config.runtime === 'kubernetes';
    this.bucket = config.bucket;
    this.s3 = new S3Client({
      region: config.region,
      forcePathStyle: Boolean(process.env.AWS_ENDPOINT_URL_S3),
      requestChecksumCalculation: 'WHEN_REQUIRED',
      maxAttempts: 3,
      requestHandler: { connectionTimeout: 4000, requestTimeout: 30000 },
    });
  }
  onApplicationShutdown(): void {
    this.s3.destroy();
  }

  async clearParts(id: string, count: number): Promise<void> {
    if (!/^[a-f0-9-]{36}$/.test(id) || count < 1 || count > 200)
      throw new Error('잘못된 업로드 경로');
    await this.s3.send(
      new DeleteObjectsCommand({
        Bucket: this.bucket,
        Delete: {
          Quiet: true,
          Objects: Array.from({ length: count }, (_, i) => ({
            Key: 'problem-intake/' + id + '/parts/' + i,
          })),
        },
      }),
    );
  }

  async put(key: string, data: Buffer, batchDigest?: string): Promise<void> {
    const sha = hash(data);
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: data,
          ...(this.versioned && batchDigest
            ? { Metadata: { 'batch-sha256': batchDigest }, IfNoneMatch: '*' }
            : {}),
          ChecksumSHA256: checksum(sha),
          CacheControl: 'private, no-store',
        }),
      );
    } catch (error) {
      // 업로드 응답 유실 후 재시도해도 같은 배치의 이전 버전을 만들지 않는다.
      if (
        !batchDigest ||
        !(error instanceof Error) ||
        error.name !== 'PreconditionFailed'
      )
        throw error;
    }
    await this.verify(key, sha, data.length);
  }
  // 첨부 파일은 최대 100MB다. API에서 파일 전체나 여러 사본을 한 번에 만들지 않는다.
  async putParts(
    key: string,
    parts: AsyncIterable<Buffer>,
    size: number,
    digest: string,
  ): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentLength: size,
        Body: Readable.from(parts, { objectMode: false }),
        ChecksumSHA256: checksum(digest),
        CacheControl: 'private, no-store',
      }),
    );
    await this.verify(key, digest, size);
  }
  async objectStream(key: string): Promise<Readable> {
    const response = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ChecksumMode: 'ENABLED',
      }),
    );
    if (!(response.Body instanceof Readable))
      fail('UNAVAILABLE', '파일을 읽지 못했습니다.', 503);
    return response.Body;
  }
  async copyAttachment(
    source: string,
    target: string,
    sha: string,
    size: number,
  ): Promise<void> {
    await this.verify(source, sha, size);
    await this.s3.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: target,
        CopySource: this.bucket + '/' + source,
        ChecksumAlgorithm: 'SHA256',
      }),
    );
    await this.verify(target, sha, size);
  }
  async get(key: string, attempt?: SavedAttempt): Promise<Buffer> {
    const response = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.readBucket(key, attempt),
        Key: key,
        ChecksumMode: 'ENABLED',
      }),
    );
    return Buffer.from(await required(response.Body).transformToByteArray());
  }
  async savedAt(key: string): Promise<Date> {
    const meta = await this.s3.send(
      new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    return required(meta.LastModified);
  }
  async verify(key: string, sha: string, size: number): Promise<void> {
    const meta = await this.s3.send(
      new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ChecksumMode: 'ENABLED',
      }),
    );
    if (meta.ContentLength !== size || meta.ChecksumSHA256 !== checksum(sha)) {
      fail('INTEGRITY', '저장된 파일을 다시 확인하고 있습니다.', 503);
    }
  }
  // 본문을 복제하지 않는 조작 묶음 영수증. DB 커밋 전에 응답이 끊겨도 실제 저장된 행과 대조한다.
  async reserveActions(key: string, body: Buffer): Promise<Buffer | null> {
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          IfNoneMatch: '*',
          ChecksumSHA256: checksum(hash(body)),
          CacheControl: 'private, no-store',
        }),
      );
      return null;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'PreconditionFailed')
        throw error;
      return this.get(key);
    }
  }
  async writeBatch(data: WorkspaceBatch, digest: string): Promise<string> {
    const key =
      prefix(data.attemptId) +
      'logs/' +
      data.batchNumber +
      '-' +
      digest +
      '.json.gz';
    await this.put(key, await compress(JSON.stringify(data)), digest);
    return key;
  }
  async readBatch(
    key: string,
    attempt?: SavedAttempt,
  ): Promise<WorkspaceBatch> {
    const bytes = await decompress(await this.get(key, attempt), {
      maxOutputLength: 16 * 1024 * 1024,
    });
    const batch = workspaceBatch.parse(JSON.parse(bytes.toString()));
    const match = key.match(/\/logs\/(\d+)-([0-9a-f]{64})\.json\.gz$/);
    if (
      (attempt && batch.attemptId !== attempt.id) ||
      (match &&
        (batch.batchNumber !== Number(match[1]) || hash(bytes) !== match[2]))
    )
      fail('INTEGRITY', '행동 기록의 응시 또는 해시가 일치하지 않습니다.', 503);
    return batch;
  }
  async manifest(
    key: string,
    attempt?: SavedAttempt,
  ): Promise<WorkspaceManifest> {
    const manifest = workspaceManifest.parse(
      JSON.parse((await this.get(key, attempt)).toString()),
    );
    if (!manifest.files.every(safeFile))
      fail('EXCLUDED', '보관할 수 없는 파일이 포함되어 있습니다.', 409);
    return manifest;
  }

  // 서명 URL은 사이드카에만 발급한다. 같은 해시의 객체를 다른 바이트로 바꿀 수 없다.
  async uploads(id: string, hashes: string[]): Promise<Record<string, string>> {
    const urls: Record<string, string> = {};
    await each(hashes, async (sha) => {
      urls[sha] = await getSignedUrl(
        this.s3,
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: objectKey(backup(id), sha),
          ChecksumSHA256: checksum(sha),
        }),
        {
          expiresIn: 300,
          // S3가 파일 검증과 HeadObject에 같은 SHA-256을 쓰도록 헤더에 서명한다.
          unhoistableHeaders: new Set(['x-amz-checksum-sha256']),
        },
      );
    });
    return urls;
  }
  // Collector가 응시 소유권, Pod와 시작 시각을 확인한 뒤에만 호출한다.
  async restore(w: Attempt): Promise<WorkspaceManifest> {
    if (w.lastCheckpoint) return this.manifest(w.lastCheckpoint);
    if (!w.materialsKey.startsWith('bundle:'))
      return this.manifest(w.materialsKey);
    const material = resolveMaterial(w.problemId, w.materialsKey);
    if (!material)
      fail('UNAVAILABLE', '응시 자료 버전을 확인할 수 없습니다.', 503);
    const root = backup(w.id);
    await this.put(objectKey(root, material.sha256), material.bytes);
    const checkpoint = await this.checkpoint(w, material.manifest);
    return this.manifest(checkpoint);
  }
  async downloads(
    w: Attempt,
    hashes: string[],
  ): Promise<Record<string, string>> {
    const image = !w.lastCheckpoint && w.materialsKey.startsWith('bundle:');
    const isRestore = !!w.lastCheckpoint || image;
    const key = w.lastCheckpoint ?? w.materialsKey;
    const root = isRestore
      ? backup(w.id)
      : key.slice(0, key.lastIndexOf('/') + 1);
    const allowed = new Set(
      (image
        ? (resolveMaterial(w.problemId, key)?.manifest.files ?? [])
        : (await this.manifest(key)).files
      ).map((f) => f.sha256),
    );
    const urls: Record<string, string> = {};
    await each(hashes, async (sha) => {
      if (!allowed.has(sha))
        fail('FORBIDDEN', '자료 목록에 없는 파일입니다.', 403);
      urls[sha] = await getSignedUrl(
        this.s3,
        new GetObjectCommand({
          Bucket: this.readBucket(key),
          Key: objectKey(root, sha),
        }),
        { expiresIn: 300 },
      );
    });
    return urls;
  }

  async checkpoint(w: Attempt, manifest: WorkspaceManifest): Promise<string> {
    if (!manifest.files.every(safeFile))
      fail('EXCLUDED', '제외 대상 파일은 저장할 수 없습니다.');
    const data = Buffer.from(JSON.stringify(manifest));
    const key = backup(w.id) + 'manifests/' + hash(data) + '.json';
    if (key === w.lastCheckpoint) return key;
    const previous = w.lastCheckpoint
      ? await this.manifest(w.lastCheckpoint)
      : { files: [] };
    const known = new Set(previous.files.map((f) => f.sha256 + ':' + f.size));
    await each(
      manifest.files.filter((f) => !known.has(f.sha256 + ':' + f.size)),
      async (f) =>
        this.verify(objectKey(backup(w.id), f.sha256), f.sha256, f.size),
    );
    await this.put(key, data);
    return key;
  }
  async collect(w: Attempt): Promise<void> {
    const keep = new Set<string>();
    for (const key of [w.lastCheckpoint, w.previousCheckpoint, w.lastValid]) {
      if (!key || keep.has(key)) continue;
      keep.add(key);
      const list = await this.manifest(key);
      for (const f of list.files) keep.add(objectKey(backup(w.id), f.sha256));
    }
    // 방금 전송을 시작한 사본이 다음 manifest에 포함될 수 있다.
    await this.remove(backup(w.id), keep, Date.now() - 10 * 60_000);
  }
  async finalize(w: Attempt, key: string): Promise<string> {
    const list = await this.manifest(key);
    if (sizeOf(list) > w.submissionLimit)
      fail('OVERSIZE', '제출 가능한 크기를 넘었습니다.', 413);
    const root = submitted(w);
    await each(
      Array.from(new Map(list.files.map((f) => [f.sha256, f])).values()),
      async (f) => {
        const target = objectKey(root, f.sha256);
        await this.s3.send(
          new CopyObjectCommand({
            Bucket: this.bucket,
            Key: target,
            ChecksumAlgorithm: 'SHA256',
            CopySource: this.bucket + '/' + objectKey(backup(w.id), f.sha256),
          }),
        );
        await this.verify(target, f.sha256, f.size);
      },
    );
    const ref = root + 'manifest.json';
    await this.put(ref, Buffer.from(JSON.stringify(list)));
    return ref;
  }
  async open(
    w: Attempt,
    path: string,
  ): Promise<{ path: string; text: string }> {
    const list = await this.manifest(required(w.submissionRef), w);
    const file = list.files.find((f) => f.path === path);
    if (!file) fail('NOT_FOUND', '목록에 없는 파일입니다.', 404);
    if (file.size > 2 * 1024 * 1024)
      fail('PREVIEW_LIMIT', '2MB 이하의 텍스트 파일만 열 수 있습니다.', 413);
    const data = await this.get(objectKey(submitted(w), file.sha256), w);
    if (hash(data) !== file.sha256)
      fail('INTEGRITY', '파일을 확인할 수 없습니다.', 503);
    if (data.includes(0))
      fail('BINARY', '바이너리 파일은 텍스트로 열 수 없습니다.', 415);
    return { path, text: data.toString('utf8') };
  }
  async cleanup(w: Attempt): Promise<void> {
    await this.remove(w.state === 'SUBMITTED' ? backup(w.id) : prefix(w.id));
  }
  async eraseGuest(a: Attempt): Promise<void> {
    if (!a.guestId || !a.trialRevokedAt || !a.cleanedAt) {
      fail('FORBIDDEN', '종료한 체험 기록만 정리할 수 있습니다.', 403);
    }
    await this.remove(prefix(a.id));
  }
  async eraseTraining(userId: string): Promise<void> {
    await this.remove('training/' + userId + '/');
  }
  private async remove(
    root: string,
    keep = new Set<string>(),
    before = Infinity,
  ): Promise<void> {
    if (this.versioned) return this.removeVersions(root, keep, before);
    let token: string | undefined;
    do {
      const page = await this.s3.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: root,
          ContinuationToken: token,
        }),
      );
      const objects =
        page.Contents?.flatMap(({ Key, LastModified }) =>
          Key && !keep.has(Key) && (LastModified?.getTime() ?? 0) < before
            ? [{ Key }]
            : [],
        ) ?? [];
      if (objects.length) {
        const removed = await this.s3.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: objects, Quiet: true },
          }),
        );
        if (removed.Errors?.length)
          fail('CLEANUP', '임시 파일 정리를 재시도합니다.', 503);
      }
      token = page.NextContinuationToken;
    } while (token);
  }
  // 버전 관리 버킷의 현재 객체만 지우면 이전 파일과 행동 기록이 남는다.
  private async removeVersions(
    root: string,
    keep: Set<string>,
    before: number,
  ) {
    if (!/^(?:workspaces|training)\/[A-Za-z0-9_-]+\/(?:backup\/)?$/.test(root))
      fail('CLEANUP', '정리할 경로를 확인해 주세요.', 503);
    let key: string | undefined;
    let version: string | undefined;
    for (;;) {
      const page = await this.s3.send(
        new ListObjectVersionsCommand({
          Bucket: this.bucket,
          Prefix: root,
          KeyMarker: key,
          VersionIdMarker: version,
        }),
      );
      const objects = [
        ...(page.Versions ?? []),
        ...(page.DeleteMarkers ?? []),
      ].flatMap((item) => {
        if (
          !item.Key?.startsWith(root) ||
          !item.VersionId ||
          !item.LastModified
        )
          fail('CLEANUP', '저장 버전을 확인할 수 없습니다.', 503);
        if (keep.has(item.Key) || item.LastModified.getTime() >= before)
          return [];
        return [{ Key: item.Key, VersionId: item.VersionId }];
      });
      if (objects.length) {
        const removed = await this.s3.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: objects, Quiet: true },
          }),
        );
        if (removed.Errors?.length)
          fail('CLEANUP', '버전 정리를 재시도합니다.', 503);
      }
      if (!page.IsTruncated) return;
      if (
        !page.NextKeyMarker ||
        (key === page.NextKeyMarker && version === page.NextVersionIdMarker)
      )
        fail('CLEANUP', '저장 목록을 다시 확인합니다.', 503);
      key = page.NextKeyMarker;
      version = page.NextVersionIdMarker;
    }
  }
}
