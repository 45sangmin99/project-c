import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type CreateProctoringSession,
  phoneConnectionSchema,
  phonePairingSchema,
  phoneSessionSchema,
  proctoringRecordSchema,
  proctoringSessionSchema,
  segmentUploadSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringPhones,
  proctoringSessions,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createInvite,
  createMember,
  type Member,
  testKeys,
} from '../identity/members.fixture.js';
import { pretendPreparation } from './photos/pretend-preparation.fixture.js';
import { RecordingStorage } from './recording-storage.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const VIDEO = Buffer.from('영상 대신 쓰는 내용');

let app: INestApplication;
let baseUrl: string;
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
});

afterAll(async () => {
  await app.close();
});

/** 컴퓨터나 휴대폰. 받은 쿠키만 보낸다. */
interface Device {
  readonly sessionId: string;
  readonly cookie: string;
  readonly setCookie: string;
  send(method: string, path: string, body?: unknown): Promise<Response>;
}

function post(path: string, body: unknown, cookie = ''): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** 휴대폰에서는 로그인하지 않으므로 컴퓨터에만 로그인한 쿠키를 넣는다. */
function createDevice(
  sessionId: string,
  setCookie: string,
  memberCookie?: string,
): Device {
  const cookie = [setCookie.split(';')[0], memberCookie]
    .filter((part) => part !== undefined)
    .join('; ');
  return {
    sessionId,
    cookie,
    setCookie,
    send: (method, path, body) =>
      fetch(`${baseUrl}/sessions/${sessionId}${path}`, {
        method,
        redirect: 'manual',
        headers: {
          cookie,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
  };
}

async function readDevice(response: Response): Promise<Device> {
  const { id } = proctoringSessionSchema.parse(await response.json());
  return createDevice(id, response.headers.get('set-cookie') ?? '');
}

async function createComputer(
  input?: CreateProctoringSession,
): Promise<Device> {
  const exam: CreateProctoringSession = input ?? {
    mode: 'exam',
    problemId: '1003',
    inviteToken: await createInvite(db, member),
  };
  const response = await post('/sessions', exam, member.cookie);
  const { sessionId, setCookie } = await readDevice(response);
  return createDevice(sessionId, setCookie, member.cookie);
}

async function createToken(computer: Device): Promise<string> {
  const response = await computer.send('POST', '/phone/pairing');
  expect(response.status).toBe(201);
  return phonePairingSchema.parse(await response.json()).token;
}

async function connectPhone(computer: Device): Promise<Device> {
  const token = await createToken(computer);
  const response = await post('/phone/connect', { token });
  expect(response.status).toBe(200);
  return readDevice(response);
}

async function findStatus(computer: Device): Promise<string> {
  const response = await computer.send('GET', '/phone');
  return phoneConnectionSchema.parse(await response.json()).status;
}

/** 준비를 확인하지 않고 바로 시작한 것으로 만든다. 시작하는 조건은 따로 확인한다. */
async function start({ sessionId }: Device): Promise<string> {
  const [session] = await db
    .update(proctoringSessions)
    .set({ startedAt: sql`now()`, filesExpireAt: sql`expires_at` })
    .where(eq(proctoringSessions.id, sessionId))
    .returning({ startedAt: proctoringSessions.startedAt });
  if (!session?.startedAt) {
    throw new Error('시작하지 못했습니다.');
  }
  return session.startedAt.toISOString();
}

function createSegment(channel: string, startedAt: string) {
  return {
    id: randomUUID(),
    channel,
    startedAt,
    durationMs: 10_000,
    mimeType: 'video/mp4',
    byteSize: VIDEO.length,
  };
}

async function uploadPhoneSegment(
  phone: Device,
  startedAt: string,
): Promise<string> {
  const segment = createSegment('phone', startedAt);
  const reserved = await phone.send('POST', '/phone/segments', segment);
  expect(reserved.status).toBe(200);
  const { uploadUrl } = segmentUploadSchema.parse(await reserved.json());
  const uploaded = await fetch(uploadUrl ?? '', {
    method: 'PUT',
    headers: { 'content-type': segment.mimeType, 'if-none-match': '*' },
    body: new Uint8Array(VIDEO),
  });
  expect(uploaded.status).toBe(200);
  const path = `/phone/segments/${segment.id}/confirm`;
  expect((await phone.send('POST', path)).status).toBe(204);
  return segment.id;
}

test('QR 코드로 연결한 휴대폰의 영상이 기록에 들어간다', async () => {
  const computer = await createComputer();
  expect(await findStatus(computer)).toBe('unpaired');
  const phone = await connectPhone(computer);
  expect(phone.sessionId).toBe(computer.sessionId);
  expect(phone.setCookie).toMatch(/HttpOnly/i);
  const startedAt = await start(computer);

  const segmentId = await uploadPhoneSegment(phone, startedAt);

  const response = await computer.send('GET', '/record');
  const record = proctoringRecordSchema.parse(await response.json());
  expect(record.segments).toMatchObject([{ id: segmentId, channel: 'phone' }]);
});

test('DB에는 토큰의 해시만 두고, 쓴 토큰은 지운다', async () => {
  const computer = await createComputer();
  const token = await createToken(computer);
  const find = () =>
    db
      .select()
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, computer.sessionId));
  const [before] = await find();
  expect(before.phonePairingHash).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(before)).not.toContain(token);

  const phone = await readDevice(await post('/phone/connect', { token }));

  const [after] = await find();
  expect(after.phonePairingHash).toBeNull();
  const [{ accessTokenHash }] = await db
    .select()
    .from(proctoringPhones)
    .where(eq(proctoringPhones.sessionId, computer.sessionId));
  expect(accessTokenHash).toMatch(/^[0-9a-f]{64}$/);
  expect(phone.cookie).not.toContain(accessTokenHash);
});

test('같은 토큰을 동시에 여러 번 써도 휴대폰 하나만 연결된다', async () => {
  const computer = await createComputer();
  const token = await createToken(computer);

  const responses = await Promise.all(
    Array.from({ length: 8 }, () => post('/phone/connect', { token })),
  );

  expect(responses.map(({ status }) => status).toSorted()).toEqual([
    200, 404, 404, 404, 404, 404, 404, 404,
  ]);
  // 나중에 다시 써도 연결되지 않는다.
  expect((await post('/phone/connect', { token })).status).toBe(404);
});

test('시간이 지난 토큰과 새로 만들기 전의 토큰은 쓸 수 없다', async () => {
  const computer = await createComputer();
  const replaced = await createToken(computer);
  const expired = await createToken(computer);
  expect((await post('/phone/connect', { token: replaced })).status).toBe(404);

  await db
    .update(proctoringSessions)
    .set({ phonePairingExpiresAt: sql`now() - interval '1 second'` })
    .where(eq(proctoringSessions.id, computer.sessionId));

  expect((await post('/phone/connect', { token: expired })).status).toBe(404);
  expect(await findStatus(computer)).toBe('unpaired');
});

test('다른 사람은 연결 토큰을 만들거나 휴대폰의 상태를 볼 수 없다', async () => {
  const computer = await createComputer();
  const other = await createComputer();
  const phone = await connectPhone(computer);
  const intruders = [
    createDevice(computer.sessionId, ''),
    createDevice(computer.sessionId, other.setCookie),
    phone,
  ];

  for (const intruder of intruders) {
    expect((await intruder.send('POST', '/phone/pairing')).status).toBe(404);
    expect((await intruder.send('GET', '/phone')).status).toBe(404);
    expect((await intruder.send('DELETE', '/phone')).status).toBe(404);
  }
});

test('휴대폰은 다른 감독에 영상을 올릴 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  await start(computer);
  const otherComputer = await createComputer();
  const otherPhone = await connectPhone(otherComputer);
  const startedAt = await start(otherComputer);
  const segment = createSegment('phone', startedAt);
  await otherPhone.send('POST', '/phone/segments', segment);

  // 자기 쿠키를 그대로, 또는 이름만 바꿔 다른 감독에 보낸다.
  const token = phone.cookie.split('=')[1];
  const intruders = [
    phone.cookie,
    `proctoring_phone_${otherComputer.sessionId}=${token}`,
    `proctoring_${otherComputer.sessionId}=${token}`,
  ].map((cookie) => createDevice(otherComputer.sessionId, cookie));
  for (const intruder of intruders) {
    for (const [path, body] of [
      ['/phone/segments', segment],
      [`/phone/segments/${segment.id}/confirm`, undefined],
      ['/phone/heartbeat', { isActive: true }],
    ] as const) {
      expect((await intruder.send('POST', path, body)).status).toBe(404);
    }
  }
  // 다른 감독의 조각 ID를 자기 감독의 것으로 가로챌 수도 없다.
  const stolen = await phone.send('POST', '/phone/segments', segment);
  expect(stolen.status).toBe(404);
});

test('휴대폰과 컴퓨터는 서로의 채널로 올릴 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const startedAt = await start(computer);
  const camera = createSegment('camera', startedAt);
  const phoneSegment = createSegment('phone', startedAt);

  for (const channel of ['camera', 'screen']) {
    const segment = createSegment(channel, startedAt);
    const response = await phone.send('POST', '/phone/segments', segment);
    expect(response.status).toBe(400);
  }
  const status = async (device: Device, path: string, body?: unknown) =>
    (await device.send('POST', path, body)).status;
  expect(await status(phone, '/segments', camera)).toBe(404);
  expect(await status(computer, '/segments', phoneSegment)).toBe(400);
  expect(await status(computer, '/phone/segments', phoneSegment)).toBe(404);

  // 상대가 올리고 있는 조각의 ID를 알아도 덮어쓰거나 확인할 수 없다.
  expect(await status(computer, '/segments', camera)).toBe(200);
  expect(await status(phone, '/phone/segments', phoneSegment)).toBe(200);
  expect(
    await status(phone, '/phone/segments', {
      ...phoneSegment,
      id: camera.id,
    }),
  ).toBe(404);
  expect(await status(phone, `/phone/segments/${camera.id}/confirm`)).toBe(404);
  expect(await status(computer, `/segments/${phoneSegment.id}/confirm`)).toBe(
    404,
  );
});

test('휴대폰은 시작, 끝, 삭제, 기록 보기를 할 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  expect((await phone.send('POST', '/start')).status).toBe(404);
  const segmentId = await uploadPhoneSegment(phone, await start(computer));

  const endedAt = new Date().toISOString();
  expect((await phone.send('POST', '/end', { endedAt })).status).toBe(404);
  // 휴대폰에서는 로그인하지 않으므로 로그인이 필요한 주소는 401이다.
  expect((await phone.send('DELETE', '')).status).toBe(401);
  expect((await phone.send('GET', '')).status).toBe(404);
  expect((await phone.send('GET', '/record')).status).toBe(401);
  const video = `/segments/${segmentId}/video`;
  expect((await phone.send('GET', video)).status).toBe(404);
  expect((await computer.send('GET', video)).status).toBe(302);
});

test('다시 연결하면 이전 휴대폰은 바꾸기 전에 찍은 영상만 올릴 수 있다', async () => {
  const computer = await createComputer();
  const previous = await connectPhone(computer);
  const startedAt = await start(computer);
  await previous.send('POST', '/phone/heartbeat', { isActive: true });
  // QR 코드를 새로 만들기만 했을 때는 이전 휴대폰이 계속 찍는다.
  const token = await createToken(computer);
  await previous.send('POST', '/phone/heartbeat', { isActive: true });
  expect(await findStatus(computer)).toBe('active');

  const next = await readDevice(await post('/phone/connect', { token }));

  // 이전 휴대폰이 남긴 소식을 새 휴대폰의 것으로 보지 않는다.
  expect(await findStatus(computer)).toBe('camera-off');
  // 지워진 감독(404)과 구별할 수 있게 403으로 답한다.
  const heartbeat = { isActive: true };
  const beat = await previous.send('POST', '/phone/heartbeat', heartbeat);
  expect(beat.status).toBe(403);
  expect(await findStatus(computer)).toBe('camera-off');

  const kept = await uploadPhoneSegment(previous, startedAt);
  const late = createSegment('phone', new Date(Date.now() + 1).toISOString());
  const reserved = await previous.send('POST', '/phone/segments', late);
  expect(reserved.status).toBe(410);
  // 새 휴대폰이 예약한 조각도 이전 휴대폰이 확인할 수 없다.
  await next.send('POST', '/phone/segments', late);
  const { uploadUrl } = segmentUploadSchema.parse(
    await (await next.send('POST', '/phone/segments', late)).json(),
  );
  await fetch(uploadUrl ?? '', {
    method: 'PUT',
    headers: { 'content-type': late.mimeType, 'if-none-match': '*' },
    body: new Uint8Array(VIDEO),
  });
  const confirm = `/phone/segments/${late.id}/confirm`;
  expect((await previous.send('POST', confirm)).status).toBe(410);
  expect((await next.send('POST', confirm)).status).toBe(204);

  const response = await computer.send('GET', '/record');
  const record = proctoringRecordSchema.parse(await response.json());
  expect(record.segments.map(({ id }) => id)).toEqual([kept, late.id]);
  // 그 밖의 권한은 없다.
  expect((await previous.send('GET', '/record')).status).toBe(401);
  expect((await previous.send('POST', '/phone/pairing')).status).toBe(404);
});

test('보관 기간이 지난 감독에는 연결하거나 소식을 보낼 수 없다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const startedAt = await start(computer);
  const token = await createToken(computer);
  await db
    .update(proctoringSessions)
    .set({ expiresAt: sql`now() - interval '1 second'` })
    .where(eq(proctoringSessions.id, computer.sessionId));

  expect((await post('/phone/connect', { token })).status).toBe(404);
  const segment = createSegment('phone', startedAt);
  for (const [path, body] of [
    ['/phone/heartbeat', { isActive: true }],
    ['/phone/segments', segment],
  ] as const) {
    expect((await phone.send('POST', path, body)).status).toBe(404);
  }
});

test('휴대폰의 소식으로 촬영, 카메라 꺼짐, 끊김을 구별한다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const beat = async (isActive: boolean) => {
    const response = await phone.send('POST', '/phone/heartbeat', { isActive });
    return proctoringSessionSchema.parse(await response.json());
  };
  expect(await findStatus(computer)).toBe('camera-off');

  expect((await beat(true)).startedAt).toBeNull();
  expect(await findStatus(computer)).toBe('active');
  const startedAt = await start(computer);
  expect((await beat(true)).startedAt).toBe(startedAt);

  await beat(false);
  expect(await findStatus(computer)).toBe('camera-off');

  await beat(true);
  await db
    .update(proctoringPhones)
    .set({ seenAt: sql`now() - interval '11 seconds'` })
    .where(eq(proctoringPhones.sessionId, computer.sessionId));
  expect(await findStatus(computer)).toBe('lost');
});

test('기업 시험은 휴대폰이 촬영하고 있어야 시작한다', async () => {
  const computer = await createComputer();
  await pretendPreparation(db, computer.sessionId);
  expect((await computer.send('POST', '/start')).status).toBe(409);
  const phone = await connectPhone(computer);
  await pretendPreparation(db, computer.sessionId);
  expect((await computer.send('POST', '/start')).status).toBe(409);

  await phone.send('POST', '/phone/heartbeat', { isActive: true });
  const first = await computer.send('POST', '/start');
  const { startedAt } = proctoringSessionSchema.parse(await first.json());
  expect(startedAt).not.toBeNull();

  // 응답을 받지 못해 다시 누를 때는 휴대폰이 끊겼어도 된다.
  await phone.send('POST', '/phone/heartbeat', { isActive: false });
  const again = await computer.send('POST', '/start');
  expect(await again.json()).toMatchObject({ startedAt });
});

test('연결한 적이 있는 감독에만 휴대폰의 빈 구간을 적는다', async () => {
  const findGapChannels = async (computer: Device) => {
    const startedAt = await start(computer);
    const endedAt = new Date(Date.parse(startedAt) + 60_000);
    await db
      .update(proctoringSessions)
      .set({ endedAt })
      .where(eq(proctoringSessions.id, computer.sessionId));
    const response = await computer.send('GET', '/record');
    const { gaps } = proctoringRecordSchema.parse(await response.json());
    return gaps.map(({ channel }) => channel);
  };
  const withPhone = await createComputer();
  await connectPhone(withPhone);
  const withoutPhone = await createComputer();
  await createToken(withoutPhone);

  expect(await findGapChannels(withPhone)).toEqual([
    'camera',
    'screen',
    'phone',
  ]);
  expect(await findGapChannels(withoutPhone)).toEqual(['camera', 'screen']);
});

test('끝난 감독에는 휴대폰을 연결할 수 없다', async () => {
  const computer = await createComputer();
  await start(computer);
  const token = await createToken(computer);
  const endedAt = new Date().toISOString();
  expect((await computer.send('POST', '/end', { endedAt })).status).toBe(204);

  expect((await post('/phone/connect', { token })).status).toBe(404);
  expect((await computer.send('POST', '/phone/pairing')).status).toBe(409);
});

test('컴퓨터에서 누르면 휴대폰이 다음 소식에 배치 사진을 찍으라는 요청을 받는다', async () => {
  const computer = await createComputer();
  const phone = await connectPhone(computer);
  const readShot = async () => {
    const response = await phone.send('POST', '/phone/heartbeat', {
      isActive: true,
    });
    return phoneSessionSchema.parse(await response.json()).placementShotId;
  };
  const request = () => computer.send('POST', '/phone/placement-shot');
  expect(await readShot()).toBeNull();

  expect((await request()).status).toBe(204);
  const first = await readShot();
  expect(first).not.toBeNull();
  // 같은 요청을 여러 번 받아도 휴대폰은 한 장만 찍는다.
  expect(await readShot()).toBe(first);
  await request();
  expect(await readShot()).not.toBe(first);

  // 휴대폰이 오래 받지 못한 요청은 버린다.
  await db
    .update(proctoringSessions)
    .set({ placementShotAt: sql`now() - interval '11 seconds'` })
    .where(eq(proctoringSessions.id, computer.sessionId));
  expect(await readShot()).toBeNull();

  // 휴대폰은 스스로 요청할 수 없고, 시작한 뒤에는 찍지 않는다.
  const byPhone = await phone.send('POST', '/phone/placement-shot');
  expect(byPhone.status).toBe(404);
  await start(computer);
  expect((await request()).status).toBe(409);
});
