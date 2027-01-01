import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  computerConnectionSchema,
  type LiveMessage,
  liveMessageSchema,
  phoneSessionSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringAccessLogs,
  proctoringPhones,
  proctoringSessions,
} from '@project-c/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../../identity/access-token.js';
import {
  createReviewer,
  registerInvite,
  type Reviewer,
  testKeys,
} from '../../identity/members.fixture.js';
import {
  getAccessCookieName,
  getPhoneCookieName,
  hashAccessToken,
} from '../session-access.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../separate-tables.fixture.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

let app: INestApplication;
let db: Database;
let tables: SeparateTables;
let baseUrl: string;
let reviewer: Reviewer;

beforeAll(async () => {
  tables = await createSeparateTables();
  ({ db } = tables);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring/sessions`;
  reviewer = await createReviewer(db);
});

afterAll(async () => {
  await app.close();
  await tables.drop();
});

function send(
  method: 'GET' | 'POST',
  path: string,
  cookie: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { cookie, 'content-type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    signal,
  });
}

/** 응시 중인 지원자 한 명. 컴퓨터와 휴대폰을 연결했다. */
async function startAttempt() {
  const inviteToken = randomUUID();
  await registerInvite(db, reviewer, inviteToken);
  const [computerToken, phoneToken] = [randomBytes(32), randomBytes(32)].map(
    (bytes) => bytes.toString('base64url'),
  );
  const [{ id }] = await db
    .insert(proctoringSessions)
    .values({
      mode: 'exam',
      problemId: '1003',
      inviteToken,
      accessTokenHash: hashAccessToken(computerToken),
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      filesExpireAt: new Date(Date.now() + 60 * 60 * 1000),
    })
    .returning({ id: proctoringSessions.id });
  await db.insert(proctoringPhones).values({
    sessionId: id,
    accessTokenHash: hashAccessToken(phoneToken),
    seenAt: new Date(),
  });
  const computer = `${getAccessCookieName(id)}=${computerToken}`;
  const phone = `${getPhoneCookieName(id)}=${phoneToken}`;
  return {
    id,
    computer,
    phone,
    beatComputer: async () =>
      computerConnectionSchema.parse(
        await (
          await send('POST', `/${id}/heartbeat`, computer, {
            isRecording: true,
            isFaceAway: false,
          })
        ).json(),
      ).live,
    beatPhone: async () =>
      phoneSessionSchema.parse(
        await (
          await send('POST', `/${id}/phone/heartbeat`, phone, {
            isActive: true,
          })
        ).json(),
      ).live,
  };
}

async function watch(id: string, device: 'computer' | 'phone') {
  const closing = new AbortController();
  const response = await send(
    'POST',
    `/${id}/live/watch`,
    reviewer.cookie,
    { device, offer: `${device}의 제안` },
    closing.signal,
  );
  const messages: LiveMessage[] = [];
  async function read(): Promise<void> {
    for await (const chunk of response.body!.pipeThrough(
      new TextDecoderStream(),
    )) {
      for (const part of chunk.split('\n\n').filter(Boolean)) {
        messages.push(
          liveMessageSchema.parse(JSON.parse(part.replace(/^data: /, ''))),
        );
      }
    }
  }
  if (response.ok) {
    read().catch(() => undefined);
  }
  return { response, messages, close: () => closing.abort() };
}

test('담당자가 보는 동안에만 컴퓨터와 휴대폰에 따로 요청하고 답을 전한다', async () => {
  const attempt = await startAttempt();
  expect(await attempt.beatComputer()).toBeNull();
  expect(await attempt.beatPhone()).toBeNull();

  const computer = await watch(attempt.id, 'computer');
  const phone = await watch(attempt.id, 'phone');
  expect(computer.response.headers.get('cache-control')).toContain(
    'no-transform',
  );
  const asked = await attempt.beatComputer();
  const askedPhone = await attempt.beatPhone();
  expect(asked?.offer).toBe('computer의 제안');
  expect(askedPhone?.offer).toBe('phone의 제안');

  const answered = await send(
    'POST',
    `/${attempt.id}/live/${asked?.id}/answer`,
    attempt.computer,
    { answer: '컴퓨터의 답' },
  );
  expect(answered.status).toBe(204);
  await send(
    'POST',
    `/${attempt.id}/phone/live/${askedPhone?.id}/answer`,
    attempt.phone,
    { answer: '휴대폰의 답' },
  );
  await vi.waitFor(() => {
    expect(computer.messages).toContainEqual({
      type: 'answer',
      answer: '컴퓨터의 답',
    });
    expect(phone.messages).toContainEqual({
      type: 'answer',
      answer: '휴대폰의 답',
    });
  });
  // 답한 뒤에는 보고 있다는 것만 알린다.
  expect(await attempt.beatComputer()).toMatchObject({
    id: asked?.id,
    offer: null,
  });

  computer.close();
  await vi.waitFor(async () => expect(await attempt.beatComputer()).toBeNull());
  expect(await attempt.beatPhone()).not.toBeNull();
  phone.close();
});

test('한 번에 한 화면에서만 보고, 닫으면 다른 화면에서 볼 수 있다', async () => {
  const { id } = await startAttempt();
  const first = await watch(id, 'computer');
  expect((await watch(id, 'computer')).response.status).toBe(409);
  first.close();
  await vi.waitFor(async () => {
    const next = await watch(id, 'computer');
    next.close();
    expect(next.response.status).toBe(200);
  });
});

test('다른 기업의 담당자는 볼 수 없고, 다른 기기는 답할 수 없다', async () => {
  const attempt = await startAttempt();
  const other = await createReviewer(db);
  const body = { device: 'computer', offer: '제안' };
  const watchAs = async (cookie: string) =>
    (await send('POST', `/${attempt.id}/live/watch`, cookie, body)).status;
  const findRouteAs = async (cookie: string) =>
    (await send('GET', `/${attempt.id}/live/route`, cookie)).status;
  expect(await watchAs('')).toBe(401);
  expect(await watchAs(other.cookie)).toBe(404);
  expect(await watchAs(attempt.computer)).toBe(401);
  expect(await findRouteAs('')).toBe(401);
  expect(await findRouteAs(other.cookie)).toBe(404);
  expect(await findRouteAs(reviewer.cookie)).toBe(200);
  expect(await attempt.beatComputer()).toBeNull();

  const watching = await watch(attempt.id, 'computer');
  const liveId = (await attempt.beatComputer())?.id;
  const answerAs = async (cookie: string, path: string) =>
    (
      await send('POST', `/${attempt.id}/${path}/${liveId}/answer`, cookie, {
        answer: '가짜 답',
      })
    ).status;
  const stranger = await startAttempt();
  expect(await answerAs(stranger.computer, 'live')).toBe(404);
  expect(await answerAs(reviewer.cookie, 'live')).toBe(404);
  // 휴대폰은 컴퓨터에 온 요청에 답할 수 없다.
  expect(await answerAs(attempt.phone, 'live')).toBe(404);
  expect(await answerAs(attempt.phone, 'phone/live')).toBe(404);
  expect(watching.messages.filter(({ type }) => type === 'answer')).toEqual([]);
  watching.close();
});

test('실시간으로 보면 조각의 ID 없이 재생한 기록을 한 번 남긴다', async () => {
  const { id } = await startAttempt();
  const watching = await watch(id, 'computer');
  watching.close();
  const logs = await db
    .select({
      viewerId: proctoringAccessLogs.viewerId,
      action: proctoringAccessLogs.action,
      fileId: proctoringAccessLogs.fileId,
    })
    .from(proctoringAccessLogs)
    .where(eq(proctoringAccessLogs.sessionId, id));
  expect(logs).toEqual([
    { viewerId: reviewer.id, action: 'video-played', fileId: null },
  ]);
});
