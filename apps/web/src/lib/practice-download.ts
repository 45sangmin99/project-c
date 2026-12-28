import { Zip, ZipPassThrough } from 'fflate';
import { z } from 'zod';

// 입력만 선별한 목록이다. 외부 저장소 전체를 내려받거나 실행하지 않는다.
const relativePath = z
  .string()
  .min(1)
  .refine((path) =>
    path
      .split('/')
      .every(
        (part) =>
          part !== '' &&
          part !== '.' &&
          part !== '..' &&
          !part.includes('\\') &&
          !part.includes('\0'),
      ),
  );
const indexSchema = z
  .object({
    repository: z
      .string()
      .regex(/^[a-zA-Z0-9_-][\w.-]*\/[a-zA-Z0-9_-][\w.-]*$/),
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    directory: relativePath,
    files: z
      .array(
        z.object({
          path: relativePath,
          bytes: z.number().int().positive(),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        }),
      )
      .min(1)
      .max(500),
  })
  .refine(
    ({ files }) =>
      new Set(files.map((file) => file.path)).size === files.length &&
      files.reduce((n, file) => n + file.bytes, 0) <= 200 * 1024 * 1024,
  );

interface DownloadOptions {
  readonly index: unknown;
  readonly signal: AbortSignal;
  readonly progress: (completed: number, total: number) => void;
}

async function checksum(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
}

async function fetchFile(
  url: string,
  signal: AbortSignal,
): Promise<ArrayBuffer> {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw Error('자료를 받지 못했습니다.');
  return response.arrayBuffer();
}

/** 앱에는 공개 파일 목록만 둔다. 내려받은 파일을 검증한 뒤 브라우저에서 묶는다. */
export async function createInputArchive({
  index,
  signal,
  progress,
}: DownloadOptions): Promise<Blob> {
  const { repository, commit, directory, files } = indexSchema.parse(index);
  const root =
    'https://raw.githubusercontent.com/' + repository + '/' + commit + '/';
  const parts: Blob[] = [];
  const zip = new Zip((error, bytes) => {
    if (error) throw error;
    parts.push(new Blob([bytes]));
  });
  const stop = new AbortController();
  const request = AbortSignal.any([signal, stop.signal]);
  let next = 0;
  let count = 0;
  async function loadFiles(): Promise<void> {
    while (next < files.length) {
      const file = files[next++];
      request.throwIfAborted();
      const path = (directory + '/' + file.path)
        .split('/')
        .map(encodeURIComponent)
        .join('/');
      const bytes = await fetchFile(root + path, request);
      if (
        bytes.byteLength !== file.bytes ||
        (await checksum(bytes)) !== file.sha256
      )
        throw Error('자료의 크기 또는 내용이 변경되었습니다.');
      request.throwIfAborted();
      const entry = new ZipPassThrough(file.path);
      zip.add(entry);
      entry.push(new Uint8Array(bytes), true);
      progress(++count, files.length);
    }
  }
  try {
    await Promise.all(
      Array.from({ length: Math.min(5, files.length) }, loadFiles),
    );
    zip.end();
    return new Blob(parts, { type: 'application/zip' });
  } finally {
    stop.abort();
    zip.terminate();
  }
}
