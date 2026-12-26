import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type PhotoCheck,
  phonePairingSchema,
  photoUploadSchema,
  type ProctoringPhoto,
  proctoringPhotosSchema,
  proctoringSessionSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringPhotos,
  proctoringSessions,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import {
  InvalidImageError,
  ModelUnavailableError,
  VisionBusyError,
} from '../../vision/errors.js';
import type { DetectedObject } from '../../vision/object-detector.js';
import { VisionService } from '../../vision/vision.service.js';
import { RecordingStorage } from '../recording-storage.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../separate-tables.fixture.js';
import { PhotoChecker } from './photo-checker.js';

// 로컬 PostgreSQL과 저장소가 필요하다. 모델은 가짜를 쓴다. 실제 모델은 detection.vision.spec.ts에서 본다.

type Find = () => Promise<DetectedObject<string>[]>;
/** 사진의 내용마다 모델이 할 일 */
const results = new Map<string, Find>();
const find = (jpeg: Buffer) =>
  results.get(jpeg.toString())?.() ?? Promise.resolve([]);
const vision = {
  prepareObjectModels: async () => {
    throw new ModelUnavailableError('모델을 준비하지 못했습니다');
  },
  findDeskObjects: vi.fn(find),
  findPlacementParts: vi.fn(find),
  countFaces: async () => 0,
};

let app: INestApplication;
let baseUrl: string;
let db: Database;
let tables: SeparateTables;

beforeAll(async () => {
  Logger.overrideLogger(false);
  tables = await createSeparateTables();
  ({ db } = tables);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(VisionService)
    .useValue(vision)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.get(RecordingStorage).createLocalBucket();
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  // 서버를 켤 때 모델을 준비하지 못해도 사진마다 다시 해 본다.
  app.get(PhotoChecker).start();
});

afterAll(async () => {
  await app.close();
  await tables.drop();
  Logger.overrideLogger(['log', 'warn', 'error']);
});

type Send = (method: string, path: string, body?: unknown) => Promise<Response>;

async function createSender(
  response: Response,
): Promise<{ id: string; send: Send }> {
  const { id } = proctoringSessionSchema.parse(await response.json());
  const cookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
  const send: Send = (method, path, body) =>
    fetch(`${baseUrl}/sessions/${id}${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { id, send };
}

const post = (path: string, body: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function prepare() {
  const computer = await createSender(
    await post('/sessions', {
      mode: 'practice',
      problemId: '1003',
      inviteToken: null,
    }),
  );
  const pairing = await computer.send('POST', '/phone/pairing');
  const { token } = phonePairingSchema.parse(await pairing.json());
  const phone = await createSender(await post('/phone/connect', { token }));

  /** 모델이 find처럼 답할 사진을 올린다. */
  async function addPhoto(
    kind: 'desk' | 'placement',
    find: Find,
  ): Promise<string> {
    const id = randomUUID();
    results.set(id, find);
    const reserved = await phone.send('POST', '/phone/photos', {
      id,
      kind,
      mimeType: 'image/jpeg',
      byteSize: id.length,
    });
    const { uploadUrl } = photoUploadSchema.parse(await reserved.json());
    await fetch(uploadUrl ?? '', {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg', 'if-none-match': '*' },
      body: id,
    });
    const confirmed = await phone.send('POST', `/phone/photos/${id}/confirm`);
    expect(confirmed.status).toBe(204);
    return id;
  }

  async function readPhoto(photoId: string): Promise<ProctoringPhoto> {
    const response = await phone.send('GET', '/phone/photos');
    const { photos } = proctoringPhotosSchema.parse(await response.json());
    const photo = photos.find(({ id }) => id === photoId);
    if (!photo) {
      throw new Error('사진이 없습니다.');
    }
    return photo;
  }

  async function readCheck(photoId: string): Promise<PhotoCheck> {
    const { check } = await readPhoto(photoId);
    if (!check) {
      throw new Error('확인하지 않는 사진입니다.');
    }
    return check;
  }

  const waitFor = (photoId: string, status: PhotoCheck['status']) =>
    vi.waitFor(
      async () => {
        const check = await readCheck(photoId);
        expect(check.status).toBe(status);
        return check;
      },
      { timeout: 6000, interval: 50 },
    );

  const accept = async (photoId: string, dismissedIndexes: number[] = []) => {
    const path = `/phone/photos/${photoId}/accept`;
    return (await phone.send('POST', path, { dismissedIndexes })).status;
  };
  return {
    computer,
    addPhoto,
    readPhoto,
    readCheck,
    waitFor,
    accept,
  };
}

const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
const book = { name: 'book', score: 0.6, box };
const phone = { name: 'phone', score: 0.5, box };

/** 부를 때까지 끝나지 않는 추론 */
function createSlowFind(found: DetectedObject<string>[]) {
  let finish = (): void => undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { find: () => finished.then(() => found), finish };
}

test('책상에서 물건을 찾으면 이름과 위치를 알리고, 치운 뒤 다시 찍으면 넘어간다', async () => {
  const { addPhoto, waitFor, accept, readPhoto } = await prepare();
  const first = await addPhoto('desk', async () => [book, phone]);

  const { objects } = await waitFor(first, 'done');

  expect(objects).toEqual([
    { ...book, isDismissed: false },
    { ...phone, isDismissed: false },
  ]);
  expect(await accept(first)).toBe(409);
  const second = await addPhoto('desk', async () => []);
  await waitFor(second, 'done');
  expect(await accept(second)).toBe(204);
  expect((await readPhoto(second)).acceptedAt).not.toBeNull();
  // 치우기 전의 사진으로는 넘어갈 수 없다.
  expect(await accept(first, [0, 1])).toBe(404);
});

test('찾은 물건마다 없다고 답하면 넘어가고, 사진과 답이 남는다', async () => {
  const { addPhoto, waitFor, accept, readPhoto } = await prepare();
  const id = await addPhoto('desk', async () => [book, phone]);
  await waitFor(id, 'done');

  expect(await accept(id, [1])).toBe(409);
  expect((await readPhoto(id)).acceptedAt).toBeNull();
  expect(await accept(id, [0, 1, 99])).toBe(204);

  const { check, acceptedAt } = await readPhoto(id);
  expect(acceptedAt).not.toBeNull();
  expect(check?.objects.map(({ isDismissed }) => isDismissed)).toEqual([
    true,
    true,
  ]);
});

test('모델을 쓸 수 없거나 사진이 깨졌으면 확인하지 못한 것으로 남기고 넘어간다', async () => {
  const { addPhoto, waitFor, accept } = await prepare();
  const id = await addPhoto('desk', async () => {
    throw new ModelUnavailableError('모델 없음');
  });
  await waitFor(id, 'unavailable');
  expect(await accept(id)).toBe(204);

  const broken = await addPhoto('placement', async () => {
    throw new InvalidImageError('깨진 사진');
  });
  await waitFor(broken, 'unreadable');
  expect(await accept(broken)).toBe(204);
});

test('기다리는 동안 앞에 있는 사진 수를 알리고, 30초가 지나면 넘어가며 늦은 결과는 버린다', async () => {
  const { addPhoto, readCheck, waitFor, accept } = await prepare();
  const other = await prepare();
  const slow = createSlowFind([book]);
  const id = await addPhoto('desk', slow.find);
  await waitFor(id, 'checking');
  const next = await other.addPhoto('desk', async () => [phone]);

  const waiting = await other.readCheck(next);
  expect(waiting.status).toBe('waiting');
  expect(waiting.aheadCount).toBeGreaterThanOrEqual(1);
  expect(await accept(id)).toBe(409);

  await db
    .update(proctoringPhotos)
    .set({ uploadedAt: sql`now() - interval '31 seconds'` })
    .where(eq(proctoringPhotos.id, id));
  expect((await readCheck(id)).status).toBe('unavailable');
  expect(await accept(id)).toBe(204);

  slow.finish();
  await other.waitFor(next, 'done');
  expect(await readCheck(id)).toEqual({
    status: 'unavailable',
    aheadCount: 0,
    objects: [],
  });
});

test('다른 사진이 밀려 있다고 하면 잠시 뒤에 다시 찾는다', async () => {
  const { addPhoto, waitFor } = await prepare();
  const find = vi
    .fn<Find>()
    .mockRejectedValueOnce(new VisionBusyError('밀림'))
    .mockResolvedValue([book]);
  const id = await addPhoto('desk', find);

  expect((await waitFor(id, 'done')).objects).toHaveLength(1);
  expect(find).toHaveBeenCalledTimes(2);
});

test('배치 사진에서는 모니터와 상반신만 찾고, 응시자가 컴퓨터에서 확인하고 넘어간다', async () => {
  const { computer, addPhoto, waitFor, readPhoto } = await prepare();
  const id = await addPhoto('placement', async () => [
    { name: 'monitor', score: 0.7, box },
    { name: 'person', score: 0.4, box },
  ]);
  const { objects } = await waitFor(id, 'done');
  expect(objects.map(({ name }) => name)).toEqual(['monitor', 'person']);
  const checked = Buffer.from(id);
  expect(vision.findPlacementParts).toHaveBeenCalledWith(checked);
  expect(vision.findDeskObjects).not.toHaveBeenCalledWith(checked);

  const accepted = await computer.send('POST', `/photos/${id}/accept`, {
    dismissedIndexes: [],
  });

  expect(accepted.status).toBe(204);
  expect((await readPhoto(id)).acceptedAt).not.toBeNull();
});

test('사진을 폐기한 감독은 건너뛰고 다음 사진을 찾는다', async () => {
  const [{ id: sessionId }] = await db
    .insert(proctoringSessions)
    .values({
      mode: 'practice',
      problemId: '1003',
      accessTokenHash: 'hash',
      startedAt: sql`now()`,
      expiresAt: sql`now() + interval '1 minute'`,
      filesExpireAt: sql`now()`,
      filesDiscardReason: 'expired',
    })
    .returning({ id: proctoringSessions.id });
  const discardedId = randomUUID();
  await db.insert(proctoringPhotos).values({
    id: discardedId,
    sessionId,
    kind: 'desk',
    mimeType: 'image/jpeg',
    byteSize: 1,
    uploadedAt: sql`now()`,
  });

  // 뒤에 올라온 사진을 확인했으면 앞의 사진은 건너뛴 것이다.
  const { addPhoto, waitFor } = await prepare();
  await waitFor(await addPhoto('desk', async () => []), 'done');
  const [discarded] = await db
    .select({
      checkStartedAt: proctoringPhotos.checkStartedAt,
      checkFailure: proctoringPhotos.checkFailure,
    })
    .from(proctoringPhotos)
    .where(eq(proctoringPhotos.id, discardedId));
  expect(discarded).toEqual({ checkStartedAt: null, checkFailure: null });
});
