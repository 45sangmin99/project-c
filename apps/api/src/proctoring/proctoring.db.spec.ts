import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type CreateProctoringSession,
  proctoringRecordSchema,
  proctoringSessionSchema,
  segmentUploadSchema,
} from '@project-c/contracts';
import {
  type Database,
  examInvites,
  proctoringPhones,
  proctoringSegments,
  proctoringSessions,
  proctoringStatuses,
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
  createReviewer,
  type Reviewer,
} from '../identity/members.fixture.js';
import { ProctoringService } from './proctoring.service.js';
import { pretendPreparation } from './photos/pretend-preparation.fixture.js';
import { RecordingStorage } from './recording-storage.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const VIDEO = Buffer.from('영상 대신 쓰는 내용');

let app: INestApplication;
let baseUrl: string;
/** 담당자로 로그인한 브라우저 */
let reviewer: Reviewer;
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
  member = await createMember(app.get<Database>(DATABASE));
  reviewer = await createReviewer(app.get<Database>(DATABASE));
});

afterAll(async () => {
  await app.close();
});

interface Client {
  readonly sessionId: string;
  readonly cookie: string;
  send(method: string, path: string, body?: unknown): Promise<Response>;
}

async function createClient(input: CreateProctoringSession): Promise<Client> {
  const response = await fetch(`${baseUrl}/sessions`, {
    method: 'POST',
    headers: { cookie: member.cookie, 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  expect(response.status).toBe(201);
  const session = proctoringSessionSchema.parse(await response.json());
  const accessCookie = response.headers.get('set-cookie')?.split(';')[0];
  const cookie = `${accessCookie}; ${member.cookie}`;
  return {
    sessionId: session.id,
    cookie,
    send: (method, path, body) =>
      fetch(`${baseUrl}/sessions/${session.id}${path}`, {
        method,
        redirect: 'manual',
        headers: { cookie, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
  };
}

const practice: CreateProctoringSession = {
  mode: 'practice',
  problemId: '1003',
  inviteToken: null,
};

const createExam = async (): Promise<CreateProctoringSession> => ({
  mode: 'exam',
  problemId: '1003',
  inviteToken: await createInvite(app.get<Database>(DATABASE), member, {
    organizationId: reviewer.organizationId,
  }),
});

function createSegment(startedAt: string, durationMs = 10_000) {
  return {
    id: randomUUID(),
    channel: 'camera',
    startedAt,
    durationMs,
    mimeType: 'video/webm',
    byteSize: VIDEO.length,
  };
}

/** 기업 시험은 준비를 모두 마친 것으로 만들고 시작한다. */
async function start(client: Client): Promise<string> {
  await pretendPhoneIsActive(client);
  await pretendPreparation(app.get<Database>(DATABASE), client.sessionId);
  const response = await client.send('POST', '/start');
  const { startedAt } = proctoringSessionSchema.parse(await response.json());
  if (startedAt === null) {
    throw new Error('시작 시각이 없습니다.');
  }
  return startedAt;
}

/** 기업 시험은 휴대폰이 촬영하고 있어야 시작한다. 연결은 phone.db.spec.ts에서 확인한다. */
async function pretendPhoneIsActive({ sessionId }: Client): Promise<void> {
  await app
    .get<Database>(DATABASE)
    .insert(proctoringPhones)
    .values({ sessionId, accessTokenHash: randomUUID(), seenAt: sql`now()` });
}

async function reserve(client: Client, segment: object) {
  const response = await client.send('POST', '/segments', segment);
  expect(response.status).toBe(200);
  return segmentUploadSchema.parse(await response.json()).uploadUrl;
}

function upload(url: string | null, body: Buffer): Promise<Response> {
  if (url === null) {
    throw new Error('업로드 주소가 없습니다.');
  }
  return fetch(url, {
    method: 'PUT',
    headers: { 'content-type': 'video/webm', 'if-none-match': '*' },
    body: new Uint8Array(body),
  });
}

test('조각을 올리고 확인하면 기록에서 볼 수 있다', async () => {
  const client = await createClient(await createExam());
  const segment = createSegment(await start(client));

  const url = await reserve(client, segment);
  // 올리기 전에는 받은 것으로 적지 않는다.
  const path = `/segments/${segment.id}`;
  expect((await client.send('POST', `${path}/confirm`)).status).toBe(409);
  expect((await client.send('GET', `${path}/video`)).status).toBe(404);

  expect((await upload(url, VIDEO)).status).toBe(200);
  expect((await client.send('POST', `${path}/confirm`)).status).toBe(204);
  // 응답을 받지 못해 다시 보내도 한 번만 저장된다.
  expect(await reserve(client, segment)).toBeNull();
  expect((await client.send('POST', `${path}/confirm`)).status).toBe(204);

  const response = await client.send('GET', '/record');
  const record = proctoringRecordSchema.parse(await response.json());
  expect(record.segments.map(({ id }) => id)).toEqual([segment.id]);

  const video = await client.send('GET', `${path}/video`);
  expect(video.status).toBe(302);
  const file = await fetch(video.headers.get('location') ?? '');
  expect(Buffer.from(await file.arrayBuffer())).toEqual(VIDEO);
});

test('컴퓨터가 센 얼굴 수와 비교한 결과를 조각과 함께 저장하고, 화면 영상이나 틀린 값은 받지 않는다', async () => {
  const client = await createClient(await createExam());
  const segment = createSegment(await start(client));
  const faceCounts = [1, 1, null, 0, 2];
  const headYaws = [0, -35, null, null, null];
  const faces = { faceCounts, faceSimilarity: 0.5, headYaws };
  await reserve(client, { ...segment, ...faces });
  // 이 값이 없던 화면이 보낸 영상도 받는다.
  const old = createSegment(segment.startedAt);
  await reserve(client, old);

  const saved = await app
    .get<Database>(DATABASE)
    .select({
      id: proctoringSegments.id,
      faceCounts: proctoringSegments.faceCounts,
      faceSimilarity: proctoringSegments.faceSimilarity,
      headYaws: proctoringSegments.headYaws,
    })
    .from(proctoringSegments)
    .where(eq(proctoringSegments.sessionId, client.sessionId));
  expect(
    Object.fromEntries(saved.map(({ id, ...values }) => [id, values])),
  ).toEqual({
    [segment.id]: faces,
    [old.id]: { faceCounts: null, faceSimilarity: null, headYaws: null },
  });

  for (const wrong of [
    { channel: 'screen', faceCounts },
    { channel: 'screen', faceSimilarity: 0.5 },
    { faceSimilarity: 1.1 },
    { channel: 'screen', headYaws },
    { headYaws: [91] },
    { headYaws: [1.5] },
    { faceCounts: [-1] },
    { faceCounts: Array(301).fill(1) },
  ]) {
    const response = await client.send('POST', '/segments', {
      ...createSegment(segment.startedAt),
      ...wrong,
    });
    expect(response.status).toBe(400);
  }
});

test('고개를 돌린 조각은 몇 분 앞에서 잰 정면과 비교해, 옆을 본 때에만 다시 계산하게 한다', async () => {
  const db = app.get<Database>(DATABASE);
  const client = await createClient(await createExam());
  const origin = Date.parse(await start(client)) - 60_000;
  const at = (seconds: number) => new Date(origin + seconds * 1000);
  await db
    .update(proctoringSessions)
    .set({ startedAt: at(-300) })
    .where(eq(proctoringSessions.id, client.sessionId));
  // 웹캠이 옆에 있는 사람. 마지막 1분은 방향을 재지 못했다.
  await db.insert(proctoringSegments).values(
    Array.from({ length: 60 }, (_, index) => ({
      ...createSegment('', 10_000),
      channel: index < 30 ? ('camera' as const) : ('screen' as const),
      sessionId: client.sessionId,
      startedAt: at((index % 30) * 10 - 300),
      uploadedAt: at(0),
      headYaws: index < 23 ? Array<number>(10).fill(18) : null,
    })),
  );
  await db.insert(proctoringSegments).values(
    Array.from({ length: 30 }, (_, index) => ({
      ...createSegment('', 10_000),
      channel: 'phone' as const,
      sessionId: client.sessionId,
      startedAt: at(index * 10 - 300),
      uploadedAt: at(0),
    })),
  );
  const add = async (seconds: number, yaw: number) => {
    const segment = {
      ...createSegment(at(seconds).toISOString()),
      faceCounts: Array<number>(10).fill(1),
      headYaws: Array<number>(10).fill(yaw),
    };
    await upload(await reserve(client, segment), VIDEO);
    await client.send('POST', `/segments/${segment.id}/confirm`);
    const [status] = await db
      .select({ factsVersion: proctoringStatuses.factsVersion })
      .from(proctoringStatuses)
      .where(eq(proctoringStatuses.sessionId, client.sessionId));
    return status?.factsVersion ?? 0;
  };
  const before = await add(0, 0);
  expect(await add(10, 25)).toBe(before);
  expect(await add(20, -15)).toBe(before + 1);

  const response = await client.send('GET', '/record');
  const { flags } = proctoringRecordSchema.parse(await response.json());
  expect(flags).toMatchObject([
    {
      type: 'head-turned',
      startedAt: at(20).toISOString(),
      endedAt: at(30).toISOString(),
    },
  ]);
});

test('신고한 크기와 다른 파일은 받지 않는다', async () => {
  const client = await createClient(await createExam());
  const segment = createSegment(await start(client));
  const url = await reserve(client, segment);

  const response = await upload(url, Buffer.concat([VIDEO, VIDEO]));

  expect(response.status).toBe(403);
});

test('이미 올린 파일은 같은 주소로 바꿀 수 없다', async () => {
  const client = await createClient(await createExam());
  const segment = createSegment(await start(client));
  const url = await reserve(client, segment);
  expect((await upload(url, VIDEO)).status).toBe(200);
  await client.send('POST', `/segments/${segment.id}/confirm`);

  const other = Buffer.from(VIDEO).fill(0);
  expect((await upload(url, other)).status).toBe(412);
  const withoutHeader = await fetch(url ?? '', {
    method: 'PUT',
    headers: { 'content-type': 'video/webm' },
    body: new Uint8Array(other),
  });
  expect(withoutHeader.status).toBe(403);
});

test('쿠키가 없거나 다른 감독의 쿠키면 거절한다', async () => {
  const client = await createClient(await createExam());
  const other = await createClient(await createExam());
  const segment = createSegment(await start(client));
  await reserve(client, segment);

  const anonymous = await fetch(`${baseUrl}/sessions/${client.sessionId}`);
  expect(anonymous.status).toBe(404);
  await start(other);
  // 다른 감독이 같은 조각 ID를 가로챌 수 없다.
  expect((await other.send('POST', '/segments', segment)).status).toBe(404);
});

test('시작하지 않으면 조각을 받지 않는다', async () => {
  const client = await createClient(await createExam());
  const segment = createSegment(new Date().toISOString());

  expect((await client.send('POST', '/segments', segment)).status).toBe(409);
});

test('담당자는 초대로 마지막 응시를 찾고 빈 구간을 본다', async () => {
  const input = await createExam();
  const { inviteToken } = input;
  const first = await createClient(input);
  await start(first);
  const client = await createClient(input);
  const startedAt = await start(client);
  // 웹캠만 40초 동안 왔다.
  const segment = createSegment(startedAt, 40_000);
  await upload(await reserve(client, segment), VIDEO);
  await client.send('POST', `/segments/${segment.id}/confirm`);

  const response = await fetch(`${baseUrl}/invites/${inviteToken}/record`, {
    headers: { cookie: reviewer.cookie },
  });
  const record = proctoringRecordSchema.parse(await response.json());

  expect(record.id).toBe(client.sessionId);
  expect(record.gaps.map(({ channel }) => channel)).toEqual([
    'screen',
    'phone',
  ]);
  // 응시자는 기업 시험의 기록을 지울 수 없다.
  expect((await client.send('DELETE', '')).status).toBe(403);
});

test('연습은 영상과 사건을 받지 않고, 시작해도 하루만 두며, 본인이 바로 지울 수 있다', async () => {
  const client = await createClient(practice);
  const response = await client.send('POST', '/start');
  const { startedAt } = proctoringSessionSchema.parse(await response.json());
  const segment = createSegment(startedAt ?? '');

  // 410이면 브라우저가 다시 보내지 않는다.
  expect((await client.send('POST', '/segments', segment)).status).toBe(410);
  const event = {
    id: randomUUID(),
    type: 'window-left',
    startedAt,
    endedAt: null,
  };
  expect((await client.send('POST', '/events', event)).status).toBe(410);
  const [saved] = await app
    .get<Database>(DATABASE)
    .select({
      hoursLeft: sql<number>`extract(epoch from ${proctoringSessions.expiresAt} - now())::int / 3600`,
    })
    .from(proctoringSessions)
    .where(eq(proctoringSessions.id, client.sessionId));
  expect(saved.hoursLeft).toBeLessThanOrEqual(24);

  expect((await client.send('DELETE', '')).status).toBe(204);
  expect((await client.send('GET', '')).status).toBe(404);
  // 행도 남지 않는다.
  expect(
    await app
      .get<Database>(DATABASE)
      .$count(proctoringSessions, eq(proctoringSessions.id, client.sessionId)),
  ).toBe(0);
});

test('보관 기간이 지난 감독만 지운다', async () => {
  const db = app.get<Database>(DATABASE);
  const expired = await createClient(await createExam());
  const kept = await createClient(await createExam());
  const segment = createSegment(await start(expired));
  await upload(await reserve(expired, segment), VIDEO);
  await db
    .update(proctoringSessions)
    .set({ expiresAt: sql`now() - interval '1 second'` })
    .where(eq(proctoringSessions.id, expired.sessionId));

  await app.get(ProctoringService).deleteExpiredSessions();

  expect((await expired.send('GET', '')).status).toBe(404);
  expect((await kept.send('GET', '')).status).toBe(200);
});

test('보관 기간이 지나면 지우기 전에도 권한이 없다', async () => {
  const client = await createClient(await createExam());
  await app
    .get<Database>(DATABASE)
    .update(proctoringSessions)
    .set({ expiresAt: sql`now() - interval '1 second'` })
    .where(eq(proctoringSessions.id, client.sessionId));

  expect((await client.send('GET', '')).status).toBe(404);
});

test('시작하지 않은 감독은 하루만, 시작한 감독은 90일 보관한다', async () => {
  const db = app.get<Database>(DATABASE);
  const findDaysLeft = async ({ sessionId }: Client) => {
    const [session] = await db
      .select({ expiresAt: proctoringSessions.expiresAt })
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
    return Math.round((+session.expiresAt - Date.now()) / 86_400_000);
  };
  const client = await createClient(await createExam());
  expect(await findDaysLeft(client)).toBe(1);

  await start(client);
  expect(await findDaysLeft(client)).toBe(90);
});

test('시작하기 전에만 준비를 취소할 수 있다', async () => {
  const exam = await createClient(await createExam());
  expect((await exam.send('DELETE', '/preparation')).status).toBe(204);
  expect((await exam.send('GET', '')).status).toBe(404);

  // 시작 응답을 받지 못한 브라우저가 취소해도 기록은 남는다.
  const started = await createClient(await createExam());
  await start(started);
  expect((await started.send('DELETE', '/preparation')).status).toBe(409);
  expect((await started.send('GET', '')).status).toBe(200);
});

test('끝난 뒤에 찍은 영상은 받지 않고, 먼저 받은 것도 지운다', async () => {
  const db = app.get<Database>(DATABASE);
  const client = await createClient(await createExam());
  const endedAt = Date.parse(await start(client)) - 20_000;
  const at = (ms: number) => new Date(endedAt + ms).toISOString();
  // 1분 전에 시작한 것으로 바꿔, 끝난 시각을 지난 시각으로 알린다.
  await db
    .update(proctoringSessions)
    .set({ startedAt: new Date(endedAt - 40_000) })
    .where(eq(proctoringSessions.id, client.sessionId));
  const add = async (startedAt: string, durationMs: number) => {
    const segment = createSegment(startedAt, durationMs);
    const uploadUrl = await reserve(client, segment);
    await upload(uploadUrl, VIDEO);
    await client.send('POST', `/segments/${segment.id}/confirm`);
    const video = await client.send('GET', `/segments/${segment.id}/video`);
    return { ...segment, uploadUrl, url: video.headers.get('location') ?? '' };
  };
  const across = await add(at(-4000), 10_000);
  const after = await add(at(0), 5000);
  const tooLong = await add(at(-4000), 60_000);
  const unconfirmed = createSegment(at(1000));
  await upload(await reserve(client, unconfirmed), VIDEO);

  await client.send('POST', '/end', { endedAt: at(0) });

  const read = async ({ url }: { url: string }) => (await fetch(url)).status;
  expect(await read(across)).toBe(200);
  expect(await read(after)).toBe(404);
  expect(await read(tooLong)).toBe(404);
  const confirm = `/segments/${unconfirmed.id}/confirm`;
  expect((await client.send('POST', confirm)).status).toBe(409);
  const next = createSegment(at(2000));
  expect((await client.send('POST', '/segments', next)).status).toBe(410);
  const response = await client.send('GET', '/record');
  const record = proctoringRecordSchema.parse(await response.json());
  // 끝에 걸친 조각은 끝난 시각까지만 보여 준다.
  expect(record.segments).toMatchObject([{ id: across.id, durationMs: 4000 }]);

  // 이미 받은 주소로 뒤늦게 올려도 기록에 나오지 않고, 정리 작업이 지운다.
  expect((await upload(after.uploadUrl, VIDEO)).status).toBe(200);
  const confirmLate = `/segments/${after.id}/confirm`;
  expect((await client.send('POST', confirmLate)).status).toBe(410);
  await db
    .update(proctoringSessions)
    .set({
      startedAt: sql`${proctoringSessions.startedAt} - interval '1 hour'`,
      endedAt: sql`${proctoringSessions.endedAt} - interval '1 hour'`,
    })
    .where(eq(proctoringSessions.id, client.sessionId));
  await db
    .update(proctoringSegments)
    .set({
      startedAt: sql`${proctoringSegments.startedAt} - interval '1 hour'`,
    })
    .where(eq(proctoringSegments.sessionId, client.sessionId));
  await app.get(ProctoringService).deleteLateSegments();
  expect(await read(after)).toBe(404);
  expect(await read(across)).toBe(200);
});

test('감독의 쿠키만으로는 시작하거나 기록을 보거나 지울 수 없지만, 로그인이 풀려도 녹화는 계속 올린다', async () => {
  const database = app.get<Database>(DATABASE);
  const client = await createClient(await createExam());
  const other = await createMember(database);
  const session = `${baseUrl}/sessions/${client.sessionId}`;
  const ownCookie = client.cookie.split('; ')[0];
  const send = (method: string, path: string, cookie: string, body?: object) =>
    fetch(`${session}${path}`, {
      method,
      redirect: 'manual',
      headers: { cookie, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  expect((await send('POST', '/start', ownCookie)).status).toBe(401);

  const segment = createSegment(await start(client));
  const reserved = await send('POST', '/segments', ownCookie, segment);
  const { uploadUrl } = segmentUploadSchema.parse(await reserved.json());
  await upload(uploadUrl, VIDEO);
  const confirm = `/segments/${segment.id}/confirm`;
  expect((await send('POST', confirm, ownCookie)).status).toBe(204);

  const video = `/segments/${segment.id}/video`;
  // 같은 컴퓨터에서 다른 사람이 로그인해도 볼 수 없다.
  for (const cookie of [ownCookie, `${ownCookie}; ${other.cookie}`]) {
    expect((await send('GET', video, cookie)).status).toBe(404);
  }
  expect((await send('GET', '/record', ownCookie)).status).toBe(401);
  expect((await send('DELETE', '', ownCookie)).status).toBe(401);
  expect(
    (await send('GET', '/record', `${ownCookie}; ${other.cookie}`)).status,
  ).toBe(404);
  // 본인은 다른 브라우저에서 로그인해도 본다.
  expect((await send('GET', video, member.cookie)).status).toBe(302);
  expect((await send('GET', '/record', member.cookie)).status).toBe(200);
});

test('감독을 시작하고 끝내면 초대의 상태가 바뀌고, 끝난 초대로는 다시 만들 수 없다', async () => {
  const input = await createExam();
  const readState = async () => {
    const [invite] = await app
      .get<Database>(DATABASE)
      .select({ state: examInvites.state })
      .from(examInvites)
      .where(eq(examInvites.token, input.inviteToken ?? ''));
    return invite.state;
  };
  const client = await createClient(input);
  expect(await readState()).toBe('not-started');
  await start(client);
  expect(await readState()).toBe('in-progress');
  const endedAt = new Date().toISOString();
  expect((await client.send('POST', '/end', { endedAt })).status).toBe(204);
  expect(await readState()).toBe('completed');

  const again = await fetch(`${baseUrl}/sessions`, {
    method: 'POST',
    headers: { cookie: member.cookie, 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  expect(again.status).toBe(409);
});
