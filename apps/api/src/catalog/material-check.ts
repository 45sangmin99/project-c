import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { ATTACHMENT_LIMIT, workspacePath } from '@project-c/contracts';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import { RandomAccessReader, fromRandomAccessReaderPromise } from 'yauzl';
import { safeFile } from '../workspaces/workspace-storage.js';

const textFiles = new Set(
  'c cc cpp cxx cs h hpp go rs swift java kt kts scala rb php py pyw ipynb r sql lua dart js jsx cjs mjs ts tsx mts cts vue svelte html htm css scss sass less sh md txt csv json jsonl xml yaml yml toml gradle properties'.split(
    ' ',
  ),
);
const imageTypes = new Map([
  ['png', '89504e470d0a1a0a'],
  ['jpg', 'ffd8ff'],
  ['jpeg', 'ffd8ff'],
  ['gif', '47494638'],
  ['bmp', '424d'],
  ['webp', '52494646'],
  ['pdf', '255044462d'],
]);

function reject(path: string): never {
  throw new BadRequestException(
    '첨부할 수 없는 파일이거나 내용과 형식이 다릅니다. ' + path.slice(0, 280),
  );
}

export function checkPaths(paths: string[]): void {
  const names = new Set<string>();
  for (const path of paths) {
    const name = path.normalize('NFC').toLowerCase();
    if (
      !workspacePath.safeParse(path).success ||
      name === 'problem.md' ||
      name.startsWith('problem.md/') ||
      !safeFile({ path, sha256: '', size: 0 }) ||
      path
        .split('/')
        .some(
          (part) => Buffer.byteLength(part) > 255 || /[ .]$|:/.test(part),
        ) ||
      names.has(name)
    )
      reject(path);
    names.add(name);
  }
  for (const path of names) {
    const parts = path.split('/');
    while (parts.length > 1) {
      parts.pop();
      if (names.has(parts.join('/'))) reject(path);
    }
  }
}

function extension(path: string): string {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  if (!textFiles.has(ext) && !imageTypes.has(ext) && ext !== 'zip')
    reject(path);
  return ext;
}

export function checkUploadName(path: string): void {
  checkPaths([path]);
  extension(path);
}

type Budget = { bytes: number; entries: number };

export interface AttachmentSource {
  readonly size: number;
  range(start: number, end: number): AsyncIterable<Buffer>;
}
class ZipReader extends RandomAccessReader {
  constructor(private readonly source: AttachmentSource) {
    super();
  }
  override _readStreamForRange(start: number, end: number): Readable {
    return Readable.from(this.source.range(start, end), { objectMode: false });
  }
}

function bufferSource(bytes: Buffer): AttachmentSource {
  return {
    size: bytes.length,
    async *range(start, end) {
      yield bytes.subarray(start, end);
    },
  };
}

// 파일 전체를 메모리에 올리지 않고 형식과 SHA-256을 함께 확인한다.
async function inspect(
  path: string,
  stream: AsyncIterable<unknown>,
  size: number,
  nested = false,
) {
  const ext = extension(path);
  const signature = imageTypes.get(ext);
  const decoder = textFiles.has(ext)
    ? new TextDecoder('utf-8', { fatal: true })
    : undefined;
  const hash = createHash('sha256');
  let header = Buffer.alloc(0);
  let length = 0;
  let crc = 0;
  // 압축 안의 추가 ZIP만 임의 위치를 읽기 위해 보관한다. 바깥 ZIP은 저장소에서 필요한 범위만 읽는다.
  if (nested && ext === 'zip' && size > 8 * 1024 * 1024)
    throw new PayloadTooLargeException(
      'ZIP 안에 넣는 추가 ZIP은 8MB까지입니다.',
    );
  const archive = nested && ext === 'zip' ? Buffer.alloc(size) : undefined;
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk) || length + chunk.length > size) reject(path);
    if (header.length < 12)
      header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)]);
    archive?.set(chunk, length);
    length += chunk.length;
    hash.update(chunk);
    if (nested) crc = crc32(chunk, crc);
    if (decoder) {
      if (chunk.includes(0)) reject(path);
      try {
        decoder.decode(chunk, { stream: true });
      } catch {
        reject(path);
      }
    }
  }
  try {
    decoder?.decode();
  } catch {
    reject(path);
  }
  if (length !== size) reject(path);
  const magic = header.toString('hex');
  if (
    /^(4d5a|7f454c46|cffaedfe|cefaedfe|feedface|feedfacf|cafebabe|0061736d)/.test(
      magic,
    )
  )
    reject(path);
  if ((ext === 'zip') !== magic.startsWith('504b0304')) reject(path);
  if (
    signature &&
    (!magic.startsWith(signature) ||
      (ext === 'webp' && !magic.endsWith('57454250')))
  )
    reject(path);
  return { crc, archive, sha256: hash.digest('hex') };
}

async function checkArchive(
  source: AttachmentSource,
  path: string,
  budget: Budget,
  level: number,
): Promise<void> {
  if (level >= 3) reject(path);
  const zip = await fromRandomAccessReaderPromise(
    new ZipReader(source),
    source.size,
    {
      lazyEntries: true,
      autoClose: false,
      validateEntrySizes: true,
      strictFileNames: true,
    },
  );
  const names: string[] = [];
  try {
    for await (const entry of zip.eachEntry()) {
      if (
        ++budget.entries > 1000 ||
        (budget.bytes += entry.uncompressedSize) > ATTACHMENT_LIMIT
      )
        throw new PayloadTooLargeException(
          'ZIP의 압축 해제 한도는 100MB, 1,000개입니다.',
        );
      const name = entry.fileName;
      const type = (entry.externalFileAttributes >>> 16) & 0xf000;
      const directory = name.endsWith('/');
      if (
        entry.isEncrypted() ||
        !entry.canDecodeFileData() ||
        (type !== 0 && type !== (directory ? 0x4000 : 0x8000))
      )
        reject(name);
      const local = await zip.readLocalFileHeaderPromise(entry);
      if (
        !entry.fileNameRaw.equals(local.fileName) ||
        entry.compressionMethod !== local.compressionMethod ||
        (local.generalPurposeBitFlag & 1) !== 0
      )
        reject(name);
      if (directory) {
        if (
          entry.uncompressedSize !== 0 ||
          !workspacePath.safeParse(name.slice(0, -1)).success
        )
          reject(name);
        continue;
      }
      checkUploadName(name);
      names.push(name);
      const data = await inspect(
        name,
        await zip.openReadStreamPromise(entry),
        entry.uncompressedSize,
        true,
      );
      if (data.crc !== entry.crc32) reject(name);
      if (data.archive)
        await checkArchive(bufferSource(data.archive), name, budget, level + 1);
    }
    checkPaths(names);
    if (!names.length) reject(path);
  } finally {
    zip.close();
  }
}

export async function checkAttachment(
  path: string,
  input: Buffer | AttachmentSource,
): Promise<string> {
  const source = Buffer.isBuffer(input) ? bufferSource(input) : input;
  const { sha256 } = await inspect(
    path,
    source.range(0, source.size),
    source.size,
  );
  if (extension(path) === 'zip') {
    try {
      await checkArchive(source, path, { bytes: 0, entries: 0 }, 0);
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof PayloadTooLargeException
      )
        throw error;
      reject(path);
    }
  }
  return sha256;
}
