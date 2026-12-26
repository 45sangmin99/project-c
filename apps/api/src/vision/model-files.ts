import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';

const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;

export interface RemoteFile {
  /** 내용이 바뀌지 않는 주소. 브랜치 대신 커밋을 적는다. */
  readonly url: string;
  readonly sha256: string;
  readonly path: string;
}

/** 파일이 없거나 내용이 다르면 받는다. 해시가 맞지 않는 파일은 남기지 않는다. */
export async function ensureFile(
  { url, sha256, path }: RemoteFile,
  signal?: AbortSignal,
): Promise<void> {
  if ((await isFile(path)) && (await hashFile(path)) === sha256) {
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  // 여러 프로세스가 함께 받아도 섞이지 않게 따로 받고, 다 받은 뒤 이름을 바꾼다.
  const partialPath = `${path}.${randomUUID()}.partial`;
  try {
    const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
    const response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok || !response.body) {
      throw new Error(`${url} 응답 ${response.status}`);
    }
    await pipeline(response.body, createWriteStream(partialPath));
    const received = await hashFile(partialPath);
    if (received !== sha256) {
      throw new Error(`${url}의 SHA-256이 다릅니다: ${received}`);
    }
    await rename(partialPath, path);
  } finally {
    await rm(partialPath, { force: true });
  }
}

async function isFile(path: string): Promise<boolean> {
  const stats = await stat(path).catch(() => null);
  return stats?.isFile() ?? false;
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}
