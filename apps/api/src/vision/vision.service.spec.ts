import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from 'vitest';
import sharp from 'sharp';
import {
  InvalidImageError,
  ModelUnavailableError,
  VisionBusyError,
} from './errors.js';
import type { VisionService } from './vision.service.js';

// 모델을 받지 않는다. 실제 모델은 detection.vision.spec.ts에서 확인한다.

const OBJECT_LIMIT = 10;
const FACE_LIMIT = 50;
const BROKEN = Buffer.from('사진이 아닌 내용');
const DESCRIPTIONS = [{ name: 'phone', texts: ['cell phone'] }];

let folder: string;
let photo: Buffer;
let vision: VisionService;
let download: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  Logger.overrideLogger(false);
  folder = await mkdtemp(join(tmpdir(), 'vision-'));
  vi.stubEnv('MODELS_DIR', folder);
  photo = await sharp({
    create: { width: 40, height: 20, channels: 3, background: '#ffffff' },
  })
    .jpeg()
    .toBuffer();
});

beforeEach(async () => {
  download = vi.fn(() => Promise.reject(new Error('연결 실패')));
  vi.stubGlobal('fetch', download);
  // 모델 폴더는 파일을 읽을 때 정해지므로 환경 변수를 바꾼 뒤에 읽는다.
  const { VisionService: Service } = await import('./vision.service.js');
  vision = new Service();
});

afterEach(async () => {
  await vision.onApplicationShutdown();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true });
  Logger.overrideLogger(['log', 'warn', 'error']);
});

test('밀린 사진이 많으면 읽지 않고 바로 거절한다', async () => {
  // 모델을 받는 중이라 앞선 요청이 끝나지 않는 상황
  let failDownload = () => {};
  const failed = new Promise<void>((resolve) => {
    failDownload = resolve;
  });
  download.mockImplementation(async () => {
    await failed;
    throw new Error('연결 실패');
  });
  const waiting = [
    ...Array.from({ length: OBJECT_LIMIT }, () =>
      vision.findObjects(photo, DESCRIPTIONS),
    ),
    ...Array.from({ length: FACE_LIMIT }, () => vision.countFaces(photo)),
  ];
  const settled = Promise.allSettled(waiting);

  // 읽었다면 InvalidImageError가 난다.
  await expect(vision.findObjects(BROKEN, DESCRIPTIONS)).rejects.toThrow(
    VisionBusyError,
  );
  await expect(vision.countFaces(BROKEN)).rejects.toThrow(VisionBusyError);

  failDownload();
  await settled;
});

test('사진 문제와 모델 문제를 다른 오류로 알린다', async () => {
  await expect(vision.countFaces(BROKEN)).rejects.toThrow(InvalidImageError);
  await expect(vision.findObjects(BROKEN, DESCRIPTIONS)).rejects.toThrow(
    InvalidImageError,
  );
  await expect(vision.countFaces(photo)).rejects.toThrow(ModelUnavailableError);
  await expect(vision.findObjects(photo, DESCRIPTIONS)).rejects.toThrow(
    ModelUnavailableError,
  );
});

test('단어 목록을 받지 못하면 요청마다 다시 받지 않는다', async () => {
  const find = () => vision.findObjects(photo, DESCRIPTIONS);
  await expect(find()).rejects.toThrow(ModelUnavailableError);
  const downloadCount = download.mock.calls.length;

  await expect(find()).rejects.toThrow(ModelUnavailableError);

  expect(download).toHaveBeenCalledTimes(downloadCount);
});
