import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type CreateProctoringSession,
  proctoringRecordSchema,
  proctoringSessionSchema,
  segmentUploadSchema,
} from '@project-c/contracts';
import { type Database, proctoringSessions } from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ProctoringService } from './proctoring.service.js';
import { RecordingStorage } from './recording-storage.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const VIDEO = Buffer.from('영상 대신 쓰는 내용');

let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.get(RecordingStorage).createLocalBucket();
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
});

afterAll(async () => {
  await app.close();
});

interface Client {
  readonly sessionId: string;
  send(method: string, path: string, body?: unknown): Promise<Response>;
}

async function createClient(input: CreateProctoringSession): Promise<Client> {
  const response = await fetch(`${baseUrl}/sessions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  expect(response.status).toBe(201);
  const session = proctoringSessionSchema.parse(await response.json());
  const cookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
  return {
    sessionId: session.id,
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

async function start(client: Client): Promise<string> {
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
    .update(proctoringSessions)
    .set({ phoneSeenAt: sql`now()` })
    .where(eq(proctoringSessions.id, sessionId));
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
    headers: { 'content-type': 'video/webm' },
    body: new Uint8Array(body),
  });
}

test('조각을 올리고 확인하면 기록에서 볼 수 있다', async () => {
  const client = await createClient(practice);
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

test('신고한 크기와 다른 파일은 받지 않는다', async () => {
  const client = await createClient(practice);
  const segment = createSegment(await start(client));
  const url = await reserve(client, segment);

  const response = await upload(url, Buffer.concat([VIDEO, VIDEO]));

  expect(response.status).toBe(403);
});

test('쿠키가 없거나 다른 감독의 쿠키면 거절한다', async () => {
  const client = await createClient(practice);
  const other = await createClient(practice);
  const segment = createSegment(await start(client));
  await reserve(client, segment);

  const anonymous = await fetch(`${baseUrl}/sessions/${client.sessionId}`);
  expect(anonymous.status).toBe(404);
  await start(other);
  // 다른 감독이 같은 조각 ID를 가로챌 수 없다.
  expect((await other.send('POST', '/segments', segment)).status).toBe(404);
});

test('시작하지 않으면 조각을 받지 않는다', async () => {
  const client = await createClient(practice);
  const segment = createSegment(new Date().toISOString());

  expect((await client.send('POST', '/segments', segment)).status).toBe(409);
});

test('담당자는 초대로 마지막 응시를 찾고 빈 구간을 본다', async () => {
  const inviteToken = `test-${randomUUID()}`;
  const input = { mode: 'exam', problemId: '1003', inviteToken } as const;
  const first = await createClient(input);
  await pretendPhoneIsActive(first);
  await start(first);
  const client = await createClient(input);
  await pretendPhoneIsActive(client);
  const startedAt = await start(client);
  const segment = createSegment(startedAt);
  await upload(await reserve(client, segment), VIDEO);
  await client.send('POST', `/segments/${segment.id}/confirm`);

  const response = await fetch(`${baseUrl}/invites/${inviteToken}/record`);
  const record = proctoringRecordSchema.parse(await response.json());

  expect(record.id).toBe(client.sessionId);
  expect(record.gaps.map(({ channel }) => channel)).toEqual(['screen']);
  // 응시자는 기업 시험의 기록을 지울 수 없다.
  expect((await client.send('DELETE', '')).status).toBe(403);
});

test('연습 기록을 지우면 파일도 사라진다', async () => {
  const client = await createClient(practice);
  const segment = createSegment(await start(client));
  await upload(await reserve(client, segment), VIDEO);
  await client.send('POST', `/segments/${segment.id}/confirm`);
  const video = await client.send('GET', `/segments/${segment.id}/video`);
  const fileUrl = video.headers.get('location') ?? '';
  expect((await fetch(fileUrl)).status).toBe(200);

  expect((await client.send('DELETE', '')).status).toBe(204);

  expect((await fetch(fileUrl)).status).toBe(404);
  expect((await client.send('GET', '')).status).toBe(404);
});

test('보관 기간이 지난 감독만 지운다', async () => {
  const db = app.get<Database>(DATABASE);
  const expired = await createClient(practice);
  const kept = await createClient(practice);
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
