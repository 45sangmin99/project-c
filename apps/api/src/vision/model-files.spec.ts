import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ensureFile, type RemoteFile } from './model-files.js';

const CONTENT = '모델 대신 쓰는 내용';
const SHA256 = createHash('sha256').update(CONTENT).digest('hex');

let server: Server;
let requestCount: number;
let folder: string;
let file: RemoteFile;

beforeEach(async () => {
  requestCount = 0;
  server = createServer((request, response) => {
    requestCount++;
    response.statusCode = request.url === '/model' ? 200 : 404;
    response.end(CONTENT);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  folder = await mkdtemp(join(tmpdir(), 'model-files-'));
  file = {
    url: `http://127.0.0.1:${port}/model`,
    sha256: SHA256,
    path: join(folder, 'models', 'model.onnx'),
  };
});

afterEach(async () => {
  server.closeAllConnections();
  server.close();
  await rm(folder, { recursive: true });
});

test('처음에만 받고 다음부터는 받아 둔 파일을 쓴다', async () => {
  await ensureFile(file);
  await ensureFile(file);

  expect(await readFile(file.path, 'utf8')).toBe(CONTENT);
  expect(requestCount).toBe(1);
});

test('받아 둔 파일이 깨졌으면 다시 받는다', async () => {
  await ensureFile(file);
  await writeFile(file.path, '깨진 내용');

  await ensureFile(file);

  expect(await readFile(file.path, 'utf8')).toBe(CONTENT);
});

test('해시가 다른 파일은 남기지 않는다', async () => {
  await expect(ensureFile({ ...file, sha256: '0'.repeat(64) })).rejects.toThrow(
    'SHA-256',
  );

  expect(await readdir(join(folder, 'models'))).toEqual([]);
});

test('서버가 오류로 답하면 실패하고 파일을 남기지 않는다', async () => {
  await expect(
    ensureFile({ ...file, url: file.url.replace('/model', '/missing') }),
  ).rejects.toThrow('404');

  expect(await readdir(join(folder, 'models'))).toEqual([]);
});

test('함께 불러도 온전한 파일 하나만 남는다', async () => {
  await Promise.all([ensureFile(file), ensureFile(file)]);

  expect(await readdir(join(folder, 'models'))).toEqual(['model.onnx']);
  expect(await readFile(file.path, 'utf8')).toBe(CONTENT);
});
