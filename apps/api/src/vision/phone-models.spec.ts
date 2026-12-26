import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PHONE_MODELS } from '@project-c/contracts';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { configureApp } from '../configure-app.js';

// 모델을 실제로 받지 않고 짧은 내용으로 대신한다.

const CONTENT = Buffer.from('모델 대신 쓰는 내용');
const SHA256 = createHash('sha256').update(CONTENT).digest('hex');

let app: INestApplication;
let baseUrl: string;
let folder: string;
const realFetch = globalThis.fetch;

beforeAll(async () => {
  Logger.overrideLogger(false);
  folder = await mkdtemp(join(tmpdir(), 'phone-models-'));
  const file = (name: string, sha256: string) => ({
    url: `https://models.test/${name}`,
    sha256,
    path: join(folder, name),
  });
  vi.doMock('./models.js', () => ({
    faceModel: file('face', SHA256),
    phoneModelFiles: {
      faceDetector: file('good', SHA256),
      faceRecognizer: file('changed', PHONE_MODELS.faceRecognizer),
    },
  }));
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    url.startsWith('https://models.test/')
      ? Promise.resolve(new Response(CONTENT))
      : realFetch(url, init),
  );
  const { VisionModule } = await import('./vision.module.js');
  const module = await Test.createTestingModule({
    imports: [VisionModule],
  }).compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring/models`;
});

afterAll(async () => {
  await app.close();
  vi.unstubAllGlobals();
  vi.doUnmock('./models.js');
  await rm(folder, { recursive: true });
  Logger.overrideLogger(['log', 'warn', 'error']);
});

test('해시로 고른 모델을 내려주고, 브라우저가 계속 쓰게 한다', async () => {
  const response = await fetch(`${baseUrl}/${SHA256}`);

  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('immutable');
  expect(response.headers.get('content-length')).toBe(String(CONTENT.length));
  expect(Buffer.from(await response.arrayBuffer())).toEqual(CONTENT);
});

test('모르는 모델은 404, 내용이 달라 준비하지 못한 모델은 503이고 저장하지 않게 한다', async () => {
  expect((await fetch(`${baseUrl}/${'0'.repeat(64)}`)).status).toBe(404);
  expect((await fetch(`${baseUrl}/..%2F..%2Fpackage.json`)).status).toBe(400);

  const response = await fetch(`${baseUrl}/${PHONE_MODELS.faceRecognizer}`);

  expect(response.status).toBe(503);
  expect(response.headers.get('cache-control') ?? '').not.toContain(
    'immutable',
  );
});
