import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type CheckedPhotoKind,
  checkedPhotoKindSchema,
  type CreateProctoringSession,
  type PhotoKind,
  phonePairingSchema,
  phoneFacePhotoSchema,
  photoUploadSchema,
  type ProctoringPhoto,
  proctoringPhotosSchema,
  proctoringSessionSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringPhones,
  proctoringPhotos,
  proctoringSessions,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../../identity/access-token.js';
import {
  createInvite,
  createMember,
  type Member,
  testKeys,
  createReviewer,
  type Reviewer,
} from '../../identity/members.fixture.js';
import { ProctoringService } from '../proctoring.service.js';
import { RecordingStorage } from '../recording-storage.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const IMAGE = Buffer.from('사진 대신 쓰는 내용');

let app: INestApplication;
let baseUrl: string;
/** 담당자로 로그인한 브라우저 */
let reviewer: Reviewer;
let db: Database;
/** 로그인한 응시자 */
let member: Member;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.get(RecordingStorage).createLocalBucket();
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  db = app.get<Database>(DATABASE);
  member = await createMember(db);
  reviewer = await createReviewer(db);
});

afterAll(async () => {
  await app.close();
});

/** 컴퓨터나 휴대폰. 받은 쿠키만 보내고, 사진은 자기 주소로 올린다. */
interface Device {
  readonly sessionId: string;
  readonly photosPath: '/photos' | '/phone/photos';
  send(method: string, path: string, body?: unknown): Promise<Response>;
}

function request(
  method: string,
  path: string,
  { body, headers = {} }: { body?: unknown; headers?: HeadersInit } = {},
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    redirect: 'manual',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function readDevice(
  response: Response,
  photosPath: Device['photosPath'],
): Promise<Device> {
  const { id } = proctoringSessionSchema.parse(await response.json());
  const ownCookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
  // 휴대폰에서는 로그인하지 않는다.
  const cookie =
    photosPath === '/photos' ? `${ownCookie}; ${member.cookie}` : ownCookie;
  return {
    sessionId: id,
    photosPath,
    send: (method, path, body) =>
      request(method, `/sessions/${id}${path}`, { body, headers: { cookie } }),
  };
}

const practice: CreateProctoringSession = {
  mode: 'practice',
  problemId: '1003',
  inviteToken: null,
};

async function createExam(): Promise<CreateProctoringSession> {
  return {
    mode: 'exam',
    problemId: '1003',
    inviteToken: await createInvite(db, member, {
      organizationId: reviewer.organizationId,
    }),
  };
}

async function createComputer(
  input?: CreateProctoringSession,
): Promise<Device> {
  const response = await request('POST', '/sessions', {
    body: input ?? (await createExam()),
    headers: { cookie: member.cookie },
  });
  return readDevice(response, '/photos');
}

async function connectPhone(computer: Device): Promise<Device> {
  const pairing = await computer.send('POST', '/phone/pairing');
  const { token } = phonePairingSchema.parse(await pairing.json());
  const response = await request('POST', '/phone/connect', { body: { token } });
  return readDevice(response, '/phone/photos');
}

/** 얼굴 말고는 휴대폰이 올린다. 휴대폰은 확인한 결과를 함께 보낸다. */
function createPhoto(kind: PhotoKind, results: object = {}) {
  return {
    id: randomUUID(),
    kind,
    mimeType: kind === 'surroundings' ? 'video/webm' : 'image/jpeg',
    byteSize: IMAGE.length,
    ...(kind !== 'face' && {
      foundObjects: checkedPhotoKindSchema.safeParse(kind).success ? [] : null,
      faceMatch: null,
    }),
    ...results,
  };
}

async function reserve(device: Device, photo: object): Promise<string | null> {
  const response = await device.send('POST', device.photosPath, photo);
  expect(response.status).toBe(200);
  return photoUploadSchema.parse(await response.json()).uploadUrl;
}

function upload(
  url: string | null,
  mimeType = 'image/jpeg',
): Promise<Response> {
  if (url === null) {
    throw new Error('업로드 주소가 없습니다.');
  }
  return fetch(url, {
    method: 'PUT',
    headers: { 'content-type': mimeType, 'if-none-match': '*' },
    body: new Uint8Array(IMAGE),
  });
}

function confirm(device: Device, photoId: string): Promise<Response> {
  return device.send('POST', `${device.photosPath}/${photoId}/confirm`);
}

async function addPhoto(
  device: Device,
  kind: PhotoKind,
  results: object = {},
): Promise<string> {
  const photo = createPhoto(kind, results);
  const url = await reserve(device, photo);
  expect((await upload(url, photo.mimeType)).status).toBe(200);
  expect((await confirm(device, photo.id)).status).toBe(204);
  return photo.id;
}

/** 휴대폰이 아무것도 찾지 못한 사진을 확인하고 넘어간다. */
async function addAcceptedPhoto(
  phone: Device,
  kind: CheckedPhotoKind,
): Promise<string> {
  const id = await addPhoto(phone, kind);
  expect((await accept(phone, id)).status).toBe(204);
  return id;
}

function accept(device: Device, photoId: string): Promise<Response> {
  return device.send('POST', `${device.photosPath}/${photoId}/accept`);
}

const confirmDeskCleared = (phone: Device) =>
  phone.send('POST', '/phone/desk-cleared');

/** 책상을 치웠다고 확인하고 책상, 주변, 배치까지 마친다. */
async function finishDesk(phone: Device): Promise<void> {
  expect((await confirmDeskCleared(phone)).status).toBe(204);
  await addAcceptedPhoto(phone, 'desk');
  await addAcceptedPhoto(phone, 'surroundings');
  await addAcceptedPhoto(phone, 'placement');
}

async function readPhotos(device: Device): Promise<ProctoringPhoto[]> {
  const response = await device.send('GET', device.photosPath);
  return proctoringPhotosSchema.parse(await response.json()).photos;
}

async function findPhotos(device: Device): Promise<[PhotoKind, string][]> {
  return (await readPhotos(device)).map(({ kind, id }) => [kind, id]);
}

async function readPhoto(
  device: Device,
  photoId: string,
): Promise<ProctoringPhoto | undefined> {
  return (await readPhotos(device)).find(({ id }) => id === photoId);
}

/** 저장소에서 파일을 바로 읽을 주소 */
async function findFileUrl(device: Device, photoId: string): Promise<string> {
  const response = await device.send('GET', `/photos/${photoId}/image`);
  expect(response.status).toBe(302);
  return response.headers.get('location') ?? '';
}

test('컴퓨터의 얼굴 사진과 휴대폰의 신분증을 받아 본인에게 보여 준다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const photo = createPhoto('face');
  const url = await reserve(computer, photo);
  // 올리기 전에는 받은 것으로 적지 않는다.
  expect((await confirm(computer, photo.id)).status).toBe(409);
  expect(await findPhotos(computer)).toEqual([]);

  expect((await upload(url)).status).toBe(200);
  expect((await confirm(computer, photo.id)).status).toBe(204);
  // 응답을 받지 못해 다시 보내도 된다.
  expect(await reserve(computer, photo)).toBeNull();
  expect((await confirm(computer, photo.id)).status).toBe(204);
  const idCardId = await addPhoto(phone, 'id-card');

  const expected = [
    ['face', photo.id],
    ['id-card', idCardId],
  ];
  expect(await findPhotos(computer)).toEqual(expected);
  expect(await findPhotos(phone)).toEqual(expected);
  const file = await fetch(await findFileUrl(computer, idCardId));
  expect(file.headers.get('content-type')).toBe('image/jpeg');
  expect(Buffer.from(await file.arrayBuffer())).toEqual(IMAGE);
});

test('컴퓨터는 신분증을, 휴대폰은 얼굴 사진을 올릴 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const face = createPhoto('face');
  const idCard = createPhoto('id-card');

  const fromPhone = await phone.send('POST', '/phone/photos', face);
  expect(fromPhone.status).toBe(400);
  const fromComputer = await computer.send('POST', '/photos', idCard);
  expect(fromComputer.status).toBe(400);
  // 쿠키가 달라 서로의 주소를 쓸 수 없다.
  expect((await phone.send('POST', '/photos', face)).status).toBe(404);
  const asPhone = await computer.send('POST', '/phone/photos', idCard);
  expect(asPhone.status).toBe(404);

  // 상대가 올린 사진을 대신 확인할 수도 없다.
  await upload(await reserve(computer, face));
  await upload(await reserve(phone, idCard));
  expect((await confirm(phone, face.id)).status).toBe(404);
  expect((await confirm(computer, idCard.id)).status).toBe(404);
  expect(await findPhotos(computer)).toEqual([]);
});

const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };

test('세워 둔 휴대폰의 배치 사진만 컴퓨터에서도 그대로 제출할 수 있다', async () => {
  const computer = await createComputer();
  const other = await createComputer();
  const phone = await connectPhone(computer);
  const deskId = await addPhoto(phone, 'desk');
  const objects = [
    { name: 'object', score: 0.9, box: { x: 0, y: 0, width: 1, height: 1 } },
  ];
  const previousId = await addPhoto(phone, 'placement');
  const placementId = await addPhoto(phone, 'placement', {
    foundObjects: objects,
  });

  expect((await accept(computer, deskId)).status).toBe(404);
  expect((await accept(computer, previousId)).status).toBe(404);
  expect((await accept(other, placementId)).status).toBe(404);
  expect((await accept(computer, placementId)).status).toBe(204);

  const placement = await readPhoto(phone, placementId);
  expect(placement?.acceptedAt).not.toBeNull();
  expect(placement?.check?.objects).toEqual(objects);
});

test('물건이 보여도 사진과 함께 남기고 넘어간다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const foundObjects = [
    { name: 'object', score: 0.6, box },
    { name: 'object', score: 0.5, box },
  ];
  const id = await addPhoto(phone, 'desk', { foundObjects });

  // 컴퓨터도 휴대폰이 찾은 것을 바로 볼 수 있다.
  const check = { status: 'done', objects: foundObjects };
  expect(await readPhoto(computer, id)).toMatchObject({
    check,
    acceptedAt: null,
  });
  expect((await accept(phone, id)).status).toBe(204);

  const photo = await readPhoto(computer, id);
  expect(photo?.acceptedAt).not.toBeNull();
  expect(photo?.check).toEqual(check);

  // 치우고 다시 찍으면 앞의 결과는 남지 않는다.
  const cleared = await addPhoto(phone, 'desk');
  expect((await readPhoto(phone, cleared))?.check?.objects).toEqual([]);
  expect((await accept(phone, cleared)).status).toBe(204);
});

test('휴대폰이 확인하지 못했으면 그렇게 남기고 넘어간다', async () => {
  const phone = await connectPhone(await createComputer());
  const id = await addPhoto(phone, 'desk', { foundObjects: null });

  expect((await readPhoto(phone, id))?.check).toEqual({
    status: 'unavailable',
    objects: [],
  });
  expect((await accept(phone, id)).status).toBe(204);
});

test('주변은 영상으로 받고, 찾은 것이 몇 초에 나왔는지 함께 남긴다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const foundObjects = [{ name: 'other-person', score: 0.8, atMs: 4000, box }];
  const id = await addPhoto(phone, 'surroundings', { foundObjects });
  expect((await accept(phone, id)).status).toBe(204);

  expect((await readPhoto(computer, id))?.check?.objects).toEqual(foundObjects);
  const file = await fetch(await findFileUrl(computer, id));
  expect(file.headers.get('content-type')).toBe('video/webm');
});

test('휴대폰은 얼굴 사진을 받아 신분증과 비교하고, 결과를 신분증과 함께 남긴다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const readFace = async () => {
    const response = await phone.send('GET', '/phone/face-photo');
    return phoneFacePhotoSchema.parse(await response.json()).photo;
  };
  expect(await readFace()).toBeNull();
  const faceId = await addPhoto(computer, 'face');

  const face = await readFace();
  expect(face?.id).toBe(faceId);
  const file = await fetch(face?.url ?? '');
  expect(Buffer.from(await file.arrayBuffer())).toEqual(IMAGE);

  const faceMatch = { facePhotoId: faceId, similarity: 0.52 };
  const id = await addPhoto(phone, 'id-card', { faceMatch });
  expect(await readPhoto(computer, id)).toMatchObject({
    faceMatch,
    check: null,
  });
  expect((await readPhoto(computer, faceId))?.faceMatch).toBeNull();
});

test('종류에 맞지 않는 결과는 받지 않는다', async () => {
  const phone = await connectPhone(await createComputer());
  const send = async (kind: PhotoKind, results: object) => {
    const photo = createPhoto(kind, results);
    return (await phone.send('POST', '/phone/photos', photo)).status;
  };
  const faceMatch = { facePhotoId: randomUUID(), similarity: 0.5 };

  expect(await send('id-card', { foundObjects: [] })).toBe(400);
  expect(await send('desk', { faceMatch })).toBe(400);
  expect(await send('desk', { foundObjects: undefined })).toBe(400);
  const outside = { name: 'object', score: 0.5, box: { ...box, x: 1.2 } };
  expect(await send('desk', { foundObjects: [outside] })).toBe(400);
  // 얼굴을 찾지 못한 것도 결과다.
  expect(
    await send('id-card', { faceMatch: { ...faceMatch, similarity: null } }),
  ).toBe(200);
});

test('다른 감독이거나 쿠키가 없으면 사진을 올리거나 볼 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const other = await createComputer();
  const faceId = await addPhoto(computer, 'face');
  const image = `/photos/${faceId}/image`;
  const path = `/sessions/${computer.sessionId}`;

  // 다른 감독의 사진은 ID를 알아도 가로채거나 볼 수 없다.
  const stolen = { ...createPhoto('face'), id: faceId };
  expect((await other.send('POST', '/photos', stolen)).status).toBe(404);
  expect((await confirm(other, faceId)).status).toBe(404);
  expect((await other.send('GET', image)).status).toBe(404);

  const body = createPhoto('face');
  const anonymous = [
    request('GET', `${path}/photos`),
    request('POST', `${path}/photos`, { body }),
    request('POST', `${path}/photos/${faceId}/confirm`),
    request('GET', `${path}${image}`),
    request('GET', `${path}/phone/photos`),
    request('POST', `${path}/phone/photos`, { body: createPhoto('id-card') }),
    request('POST', `${path}/phone/photos/${faceId}/confirm`),
    request('GET', `${path}/phone/face-photo`),
  ];
  for (const response of await Promise.all(anonymous)) {
    expect(response.status).toBe(404);
  }
  // 휴대폰은 신분증과 비교할 얼굴 사진만 따로 받고, 다른 사진은 볼 수 없다.
  expect((await phone.send('GET', image)).status).toBe(404);
});

test('다시 찍으면 마지막 사진만 남고 먼저 찍은 파일은 지운다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const faceId = await addPhoto(computer, 'face');
  const firstId = await addPhoto(phone, 'id-card');
  const firstUrl = await findFileUrl(computer, firstId);
  const late = createPhoto('id-card');
  const lateUrl = await reserve(phone, late);

  const lastId = await addPhoto(phone, 'id-card');

  const expected = [
    ['face', faceId],
    ['id-card', lastId],
  ];
  expect(await findPhotos(computer)).toEqual(expected);
  expect((await fetch(firstUrl)).status).toBe(404);
  const firstImage = await computer.send('GET', `/photos/${firstId}/image`);
  expect(firstImage.status).toBe(404);
  // 먼저 찍은 사진이 늦게 도착해도 마지막 것을 바꾸지 못한다.
  await upload(lateUrl);
  expect((await confirm(phone, late.id)).status).toBe(404);
  expect(await findPhotos(computer)).toEqual(expected);
});

test('바꾼 휴대폰은 신분증을 올릴 수 없다', async () => {
  const computer = await createComputer();
  const previous = await connectPhone(computer);
  const photo = createPhoto('id-card');
  await upload(await reserve(previous, photo));

  const phone = await connectPhone(computer);

  expect((await confirm(previous, photo.id)).status).toBe(403);
  const another = createPhoto('id-card');
  const reserved = await previous.send('POST', '/phone/photos', another);
  expect(reserved.status).toBe(403);
  await addPhoto(phone, 'id-card');
});

test('신분증을 치우기 전이라 촬영 중이 아니면 준비를 모두 마쳐도 기업 시험을 시작하지 않는다', async () => {
  const computer = await createComputer(await createExam());
  const phone = await connectPhone(computer);
  const beat = (isActive: boolean) =>
    phone.send('POST', '/phone/heartbeat', { isActive });
  await beat(true);
  await addPhoto(computer, 'face');
  await beat(false);
  await addPhoto(phone, 'id-card');
  await finishDesk(phone);
  expect((await computer.send('POST', '/start')).status).toBe(409);

  await beat(true);

  expect((await computer.send('POST', '/start')).status).toBe(200);
});

test('기업 시험은 얼굴 사진, 신분증, 책상을 치웠다는 확인, 책상, 주변, 배치가 모두 있어야 시작한다', async () => {
  const computer = await createComputer(await createExam());
  const phone = await connectPhone(computer);
  await phone.send('POST', '/phone/heartbeat', { isActive: true });
  const start = async () => (await computer.send('POST', '/start')).status;
  expect(await start()).toBe(409);
  await addPhoto(computer, 'face');
  expect(await start()).toBe(409);
  // 주소만 받고 올리지 않은 신분증은 없는 것으로 본다.
  await reserve(phone, createPhoto('id-card'));
  expect(await start()).toBe(409);

  await addPhoto(phone, 'id-card');
  expect(await start()).toBe(409);
  await addAcceptedPhoto(phone, 'desk');
  await addAcceptedPhoto(phone, 'placement');
  await confirmDeskCleared(phone);
  // 주변 영상도 있어야 한다.
  expect(await start()).toBe(409);
  await addAcceptedPhoto(phone, 'surroundings');

  // 다시 찍은 사진은 확인하고 넘어가야 한다.
  const deskId = await addPhoto(phone, 'desk');
  expect(await start()).toBe(409);
  await accept(phone, deskId);

  expect(await start()).toBe(200);
});

test('휴대폰을 바꾸면 자리가 달라지므로 배치를 다시 확인해야 시작한다', async () => {
  const computer = await createComputer(await createExam());
  const previous = await connectPhone(computer);
  await addPhoto(computer, 'face');
  await addPhoto(previous, 'id-card');
  await finishDesk(previous);
  const placed = await findPhotos(computer);
  const previousId = placed.find(([kind]) => kind === 'placement')?.[1] ?? '';

  const phone = await connectPhone(computer);
  await phone.send('POST', '/phone/heartbeat', { isActive: true });

  expect((await computer.send('POST', '/start')).status).toBe(409);
  // 이전 자리에서 찍은 사진은 보이지 않고 그 사진으로 넘어갈 수도 없다. 책상 사진은 그대로 쓴다.
  const kinds = (await findPhotos(computer)).map(([kind]) => kind);
  expect(kinds).not.toContain('placement');
  expect(kinds).toContain('desk');
  expect((await accept(phone, previousId)).status).toBe(404);
  expect((await computer.send('POST', '/start')).status).toBe(409);

  await addAcceptedPhoto(phone, 'placement');
  expect((await computer.send('POST', '/start')).status).toBe(200);
  // 시험 중에 바꾸면 시작할 때의 확인을 그대로 둔다.
  await connectPhone(computer);
  const response = await computer.send('GET', '/photos');
  const { photos } = proctoringPhotosSchema.parse(await response.json());
  const placement = photos.find(({ kind }) => kind === 'placement');
  expect(placement?.acceptedAt).not.toBeNull();
});

test('연습은 사진을 올릴 주소를 주지 않고, 어느 단계까지 마쳤는지만 적는다', async () => {
  const createUploadUrl = vi.spyOn(
    app.get(RecordingStorage),
    'createUploadUrl',
  );
  const computer = await createComputer(practice);
  const phone = await connectPhone(computer);
  const objects = [
    { name: 'book', score: 0.9, box: { x: 0, y: 0, width: 0.5, height: 0.5 } },
  ];
  for (const [kind, foundObjects] of [
    ['id-card', null],
    ['desk', []],
    ['surroundings', []],
    ['placement', objects],
  ] as const) {
    const photo = createPhoto(kind, { foundObjects });
    expect(await reserve(phone, photo)).toBeNull();
    expect((await confirm(phone, photo.id)).status).toBe(204);
  }

  expect(createUploadUrl).not.toHaveBeenCalled();
  createUploadUrl.mockRestore();
  const photos = await readPhotos(computer);
  expect(photos.map(({ kind }) => kind).toSorted()).toEqual([
    'desk',
    'id-card',
    'placement',
    'surroundings',
  ]);
  const placement = photos.find(({ kind }) => kind === 'placement');
  expect(placement?.check?.objects).toEqual(objects);
  // 모두 마치지 않아도 시작한다.
  expect((await computer.send('POST', '/start')).status).toBe(200);
  expect((await computer.send('DELETE', '')).status).toBe(204);
});

test('주변만 영상으로 받고 나머지는 사진으로 받는다', async () => {
  const phone = await connectPhone(await createComputer());
  const send = async (kind: PhotoKind, mimeType: string) => {
    const photo = { ...createPhoto(kind), mimeType };
    return (await phone.send('POST', '/phone/photos', photo)).status;
  };

  expect(await send('desk', 'video/webm')).toBe(400);
  expect(await send('surroundings', 'image/jpeg')).toBe(400);
  expect(await send('surroundings', 'video/mp4')).toBe(200);
});

test('시작한 뒤에는 넘어갈 수 없고, 컴퓨터는 책상을 대신 넘어갈 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const deskId = await addPhoto(phone, 'desk');
  expect((await accept(computer, deskId)).status).toBe(404);
  expect((await confirmDeskCleared(computer)).status).toBe(404);

  await startNow(computer);

  expect((await confirmDeskCleared(phone)).status).toBe(409);
  expect((await accept(phone, deskId)).status).toBe(409);
  const response = await computer.send('GET', '/photos');
  const found = proctoringPhotosSchema.parse(await response.json());
  expect(found.deskClearedAt).toBeNull();
});

test('시작한 뒤에는 컴퓨터도 휴대폰도 사진을 올릴 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const pendingIdCard = createPhoto('id-card');
  await upload(await reserve(phone, pendingIdCard));
  const faceId = await addPhoto(computer, 'face');
  const pending = createPhoto('face');
  await upload(await reserve(computer, pending));

  await startNow(computer);

  expect((await confirm(computer, pending.id)).status).toBe(409);
  const next = await computer.send('POST', '/photos', createPhoto('face'));
  expect(next.status).toBe(409);
  expect((await confirm(phone, pendingIdCard.id)).status).toBe(409);
  // 시작한 뒤에 다시 연결한 휴대폰도 마찬가지다.
  const reconnected = await connectPhone(computer);
  const idCard = createPhoto('id-card');
  const late = await reconnected.send('POST', '/phone/photos', idCard);
  expect(late.status).toBe(409);
  expect(await findPhotos(computer)).toEqual([['face', faceId]]);
});

test('사진을 확인하는 중에 시작해도 순서가 정해져, 시작한 뒤에 사진이 바뀌지 않는다', async () => {
  const { computer } = await prepareExam();
  const findFace = async () =>
    (await findPhotos(computer)).find(([kind]) => kind === 'face')?.[1];
  const firstId = await findFace();
  const next = createPhoto('face');
  await upload(await reserve(computer, next));
  let confirming: Promise<Response> | undefined;
  let starting: Promise<Response> | undefined;
  let isStartedFirst = false;

  // 사진의 행을 잠가, 확인이 상태를 본 다음 사진을 고치기 직전에 멈추게 한다.
  await db.transaction(async (tx) => {
    await tx
      .select({ id: proctoringPhotos.id })
      .from(proctoringPhotos)
      .where(eq(proctoringPhotos.id, next.id))
      .for('update');
    confirming = confirm(computer, next.id);
    await setTimeout(300);
    starting = computer.send('POST', '/start');
    isStartedFirst = await Promise.race([
      starting.then(() => true),
      setTimeout(700, false),
    ]);
  });

  expect((await starting)?.status).toBe(200);
  expect((await confirming)?.status).toBe(isStartedFirst ? 409 : 204);
  expect(await findFace()).toBe(isStartedFirst ? firstId : next.id);
});

/** 감독의 행을 잠근 요청이 멈춰 있는 동안 시작을 누르고, 두 응답을 돌려준다. */
async function startDuring(
  computer: Device,
  /** 요청이 감독의 행을 잠근 다음 고칠 행을 먼저 잠가 멈추게 한다. */
  block: (tx: Pick<Database, 'select'>) => Promise<unknown>,
  request: () => Promise<Response>,
): Promise<{ changed: number; started: number }> {
  let changing: Promise<Response> | undefined;
  let starting: Promise<Response> | undefined;
  await db.transaction(async (tx) => {
    await block(tx);
    changing = request();
    await setTimeout(300);
    starting = computer.send('POST', '/start');
    await setTimeout(300);
  });
  return {
    changed: (await changing)?.status ?? 0,
    started: (await starting)?.status ?? 0,
  };
}

/** 준비를 확인하지 않고 바로 시작한 것으로 만든다. */
async function startNow({ sessionId }: Device): Promise<void> {
  await db
    .update(proctoringSessions)
    .set({ startedAt: sql`now()`, filesExpireAt: sql`expires_at` })
    .where(eq(proctoringSessions.id, sessionId));
}

async function prepareExam(): Promise<{ computer: Device; phone: Device }> {
  const computer = await createComputer(await createExam());
  const phone = await connectPhone(computer);
  await phone.send('POST', '/phone/heartbeat', { isActive: true });
  await addPhoto(computer, 'face');
  await addPhoto(phone, 'id-card');
  await finishDesk(phone);
  return { computer, phone };
}

test('책상을 다시 찍는 중에 시작하면, 확인하지 않은 새 사진으로는 시작하지 않는다', async () => {
  const { computer, phone } = await prepareExam();
  const next = createPhoto('desk');
  await upload(await reserve(phone, next));

  const { changed, started } = await startDuring(
    computer,
    (tx) =>
      tx
        .select({ id: proctoringPhotos.id })
        .from(proctoringPhotos)
        .where(eq(proctoringPhotos.id, next.id))
        .for('update'),
    () => confirm(phone, next.id),
  );

  expect({ changed, started }).toEqual({ changed: 204, started: 409 });
});

test('휴대폰을 바꾸는 중에 시작하면, 촬영하지 않는 새 휴대폰으로는 시작하지 않는다', async () => {
  const { computer } = await prepareExam();
  const pairing = await computer.send('POST', '/phone/pairing');
  const { token } = phonePairingSchema.parse(await pairing.json());

  const { changed, started } = await startDuring(
    computer,
    (tx) =>
      tx
        .select({ id: proctoringPhones.id })
        .from(proctoringPhones)
        .where(eq(proctoringPhones.sessionId, computer.sessionId))
        .for('update'),
    () => request('POST', '/phone/connect', { body: { token } }),
  );

  expect({ changed, started }).toEqual({ changed: 200, started: 409 });
});

test('담당자는 초대로 마지막 응시의 사진을 보고, 로그인하지 않으면 볼 수 없다', async () => {
  const exam = await createExam();
  const path = `/invites/${exam.inviteToken}/photos`;
  const findAsReviewer = () =>
    request('GET', path, { headers: { cookie: reviewer.cookie } });
  const startExam = async () => {
    const computer = await createComputer(exam);
    const phone = await connectPhone(computer);
    await phone.send('POST', '/phone/heartbeat', { isActive: true });
    const faceId = await addPhoto(computer, 'face');
    const idCardId = await addPhoto(phone, 'id-card');
    await finishDesk(phone);
    // 시작하지 않은 응시는 감독 기록이 없는 것과 같다.
    const before = (await findAsReviewer()).status;
    expect((await computer.send('POST', '/start')).status).toBe(200);
    return { computer, faceId, idCardId, before };
  };
  expect((await startExam()).before).toBe(404);
  const { computer, faceId, idCardId } = await startExam();

  const response = await findAsReviewer();

  const found = proctoringPhotosSchema.parse(await response.json());
  expect(found.sessionId).toBe(computer.sessionId);
  expect(found.photos.map(({ kind, id }) => [kind, id])).toEqual(
    expect.arrayContaining([
      ['face', faceId],
      ['id-card', idCardId],
    ]),
  );
  expect(found.photos.map(({ kind }) => kind)).toEqual(
    expect.arrayContaining(['desk', 'placement']),
  );
  expect(found.deskClearedAt).not.toBeNull();
  const image = `/sessions/${computer.sessionId}/photos/${idCardId}/image`;
  const viewed = await request('GET', image, {
    headers: { cookie: reviewer.cookie },
  });
  expect(viewed.status).toBe(302);
  expect((await request('GET', path)).status).toBe(401);
  expect((await request('GET', image)).status).toBe(404);
});

test('보관 기간이 지나면 사진도 볼 수 없고, 감독과 함께 지운다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const faceUrl = await findFileUrl(computer, await addPhoto(computer, 'face'));
  const idCardId = await addPhoto(phone, 'id-card');
  const idCardUrl = await findFileUrl(computer, idCardId);
  await db
    .update(proctoringSessions)
    .set({ expiresAt: sql`now() - interval '1 second'` })
    .where(eq(proctoringSessions.id, computer.sessionId));

  const image = `/sessions/${computer.sessionId}/photos/${idCardId}/image`;
  const asReviewer = { headers: { cookie: reviewer.cookie } };
  expect((await request('GET', image, asReviewer)).status).toBe(404);

  await app.get(ProctoringService).deleteExpiredSessions();

  expect((await fetch(faceUrl)).status).toBe(404);
  expect((await fetch(idCardUrl)).status).toBe(404);
  const rows = await db
    .select({ id: proctoringPhotos.id })
    .from(proctoringPhotos)
    .where(eq(proctoringPhotos.sessionId, computer.sessionId));
  expect(rows).toEqual([]);
});
