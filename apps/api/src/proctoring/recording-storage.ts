import {
  BucketAlreadyOwnedByYou,
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  ListObjectVersionsCommand,
  type ObjectIdentifier,
  NotFound,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';

const URL_LIFETIME_SECONDS = 5 * 60;
/** S3가 요청 하나로 지울 수 있는 개수 */
const MAX_DELETED_COUNT = 1000;

/** compose.yaml의 storage. 이 키를 배포 환경에 쓰지 않는다. */
const LOCAL_BUCKET = 'project-c-local';
const LOCAL_CLIENT: S3ClientConfig = {
  endpoint: 'http://localhost:9190',
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: 'local', secretAccessKey: 'localsecret' },
};

interface UploadTarget {
  readonly key: string;
  readonly mimeType: string;
  readonly byteSize: number;
}

/** 영상 파일을 두는 S3. S3_BUCKET을 지정하지 않으면 로컬 저장소를 쓴다. */
@Injectable()
export class RecordingStorage {
  private readonly isLocal = !process.env.S3_BUCKET;
  private readonly bucket = process.env.S3_BUCKET || LOCAL_BUCKET;
  private readonly client = new S3Client({
    // AWS의 리전과 키는 SDK가 환경 변수에서 읽는다.
    ...(this.isLocal ? LOCAL_CLIENT : {}),
    // 켜 두면 브라우저가 계산할 수 없는 체크섬까지 업로드 주소에 들어간다.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });

  async createLocalBucket(): Promise<void> {
    if (!this.isLocal) {
      return;
    }
    try {
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (!(error instanceof BucketAlreadyOwnedByYou)) {
        throw error;
      }
    }
  }

  /**
   * 형식과 크기가 다른 파일은 이 주소로 올릴 수 없다.
   * 이미 올린 파일도 바꿀 수 없다. 다시 올리면 저장소가 412로 거절한다.
   */
  createUploadUrl({ key, mimeType, byteSize }: UploadTarget): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: mimeType,
        ContentLength: byteSize,
        IfNoneMatch: '*',
      }),
      {
        expiresIn: URL_LIFETIME_SECONDS,
        signableHeaders: new Set([
          'content-type',
          'content-length',
          'host',
          'if-none-match',
        ]),
        // 주소에 넣으면 브라우저가 헤더를 빼고 올려도 통과할 수 있다.
        unhoistableHeaders: new Set(['if-none-match']),
      },
    );
  }

  createDownloadUrl(key: string): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: URL_LIFETIME_SECONDS },
    );
  }

  /** 파일이 없으면 null을 돌려준다. */
  async findByteSize(key: string): Promise<number | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return head.ContentLength ?? null;
    } catch (error) {
      if (error instanceof NotFound) {
        return null;
      }
      throw error;
    }
  }

  async deleteFolder(prefix: string): Promise<void> {
    if (!/^proctoring\/[a-zA-Z0-9_-]+\/$/.test(prefix)) {
      throw new Error('감독 세션 폴더를 확인할 수 없습니다.');
    }
    if (!this.isLocal) {
      return this.deleteVersions(prefix);
    }
    while (true) {
      // 한 번에 1,000개까지 읽고 지운다. 지운 파일은 다음 목록에 나오지 않는다.
      const { Contents: files = [] } = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix }),
      );
      if (files.length === 0) {
        return;
      }
      const objects = files.map(({ Key }) => {
        if (!Key?.startsWith(prefix)) {
          throw new Error('감독 파일 목록을 확인할 수 없습니다.');
        }
        return { Key };
      });
      await this.deleteBatch(objects);
    }
  }

  /** 없는 파일은 지운 것으로 본다. */
  async deleteFiles(keys: readonly string[]): Promise<void> {
    const groups = new Map<string, Set<string>>();
    for (const key of keys) {
      const prefix = /^proctoring\/[a-zA-Z0-9_-]+\//.exec(key)?.[0];
      if (
        !prefix ||
        !/^(photos|segments)\/[a-zA-Z0-9_-]+$/.test(key.slice(prefix.length))
      ) {
        throw new Error('감독 파일의 경로를 확인할 수 없습니다.');
      }
      const group = groups.get(prefix) ?? new Set<string>();
      group.add(key);
      groups.set(prefix, group);
    }
    for (const [prefix, group] of groups) {
      if (this.isLocal) {
        await this.deleteBatch(Array.from(group, (Key) => ({ Key })));
      } else {
        await this.deleteVersions(prefix, group);
      }
    }
  }

  /** 현재 파일과 과거 버전, 삭제 표시를 함께 지운다. 일부 파일만 버릴 때는 정확한 키만 고른다. */
  private async deleteVersions(
    prefix: string,
    selected?: Set<string>,
  ): Promise<void> {
    let key: string | undefined;
    let version: string | undefined;
    // 다음 페이지가 같은 키의 과거 버전으로 시작할 수 있어 커서를 읽고 나서 지운다.
    let previous: ObjectIdentifier[] = [];
    while (true) {
      const page = await this.client.send(
        new ListObjectVersionsCommand({
          Bucket: this.bucket,
          Prefix: prefix,
          KeyMarker: key,
          VersionIdMarker: version,
        }),
      );
      const objects: ObjectIdentifier[] = [];
      for (const entry of [
        ...(page.Versions ?? []),
        ...(page.DeleteMarkers ?? []),
      ]) {
        const { Key, VersionId } = entry;
        if (!Key?.startsWith(prefix) || !VersionId) {
          throw new Error('감독 파일 버전을 확인할 수 없습니다.');
        }
        if (!selected || selected.has(Key)) {
          objects.push({ Key, VersionId });
        }
      }
      if (
        page.IsTruncated &&
        (!page.NextKeyMarker ||
          !page.NextKeyMarker.startsWith(prefix) ||
          (page.NextKeyMarker === key && page.NextVersionIdMarker === version))
      ) {
        throw new Error('감독 파일 목록을 다시 확인해야 합니다.');
      }
      await this.deleteBatch(previous);
      if (!page.IsTruncated) {
        await this.deleteBatch(objects);
        return;
      }
      previous = objects;
      key = page.NextKeyMarker;
      version = page.NextVersionIdMarker;
    }
  }

  private async deleteBatch(objects: ObjectIdentifier[]): Promise<void> {
    for (let start = 0; start < objects.length; start += MAX_DELETED_COUNT) {
      const { Errors: errors = [] } = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: {
            Objects: objects.slice(start, start + MAX_DELETED_COUNT),
            Quiet: true,
          },
        }),
      );
      if (errors.length > 0) {
        throw new Error(
          '감독 파일 ' + errors.length + '개 삭제를 다시 시도해야 합니다.',
        );
      }
    }
  }
}
