import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type ComputerHeartbeat,
  type MonitoredAttempt,
  type MonitorMessage,
  monitorMessageSchema,
  stillsSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringEvents,
  proctoringPhones,
  proctoringPhotos,
  proctoringSegments,
  proctoringSessions,
  proctoringStatuses,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../../identity/access-token.js';
import {
  testKeys,
  createReviewer,
  type Reviewer,
  registerInvite,
} from '../../identity/members.fixture.js';
import { ProctoringService } from '../proctoring.service.js';
import { FlagSummaryService } from '../flags/flag-summary.service.js';
import { StatusService } from '../status/status.service.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../separate-tables.fixture.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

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
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  reviewer = await createReviewer(db);
});

afterAll(async () => {
  await app.close();
  await tables.drop();
});

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000);

async function createSession(
  inviteToken: string,
  { startedAt, endedAt }: { startedAt: Date | null; endedAt?: Date },
): Promise<string> {
  await registerInvite(db, reviewer, inviteToken);
  const [{ id }] = await db
    .insert(proctoringSessions)
    .values({
      mode: 'exam',
      problemId: '1003',
      inviteToken,
      accessTokenHash: randomUUID(),
      startedAt,
      endedAt,
      expiresAt: sql`now() + interval '1 day'`,
      filesExpireAt: startedAt && sql`now() + interval '1 day'`,
    })
    .returning({ id: proctoringSessions.id });
  return id;
}

async function addSegment(
  sessionId: string,
  secondsAgo: number,
  faceCounts: number[],
): Promise<void> {
  await db.insert(proctoringSegments).values({
    id: randomUUID(),
    sessionId,
    channel: 'camera',
    mimeType: 'video/webm',
    byteSize: 1,
    startedAt: ago(secondsAgo),
    durationMs: 10_000,
    uploadedAt: ago(secondsAgo - 10),
    faceCounts,
  });
}

const beat = (sessionId: string, changes: Partial<ComputerHeartbeat> = {}) =>
  app.get(StatusService).recordHeartbeat(sessionId, {
    isRecording: true,
    isFaceAway: false,
    ...changes,
  });

const addPhone = (sessionId: string, seenAt: Date | null) =>
  db
    .insert(proctoringPhones)
    .values({ sessionId, accessTokenHash: randomUUID(), seenAt });

const watch = (inviteTokens: string[], signal?: AbortSignal) =>
  fetch(`${baseUrl}/monitor/stream`, {
    method: 'POST',
    headers: { cookie: reviewer.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ inviteTokens }),
    signal,
  });

/** 현황판을 열어 받은 소식을 차례로 모은다. */
async function openBoard(inviteTokens: string[]) {
  const closing = new AbortController();
  const response = await watch(inviteTokens, closing.signal);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-transform');
  const messages: MonitorMessage[] = [];
  const attempts = new Map<string, MonitoredAttempt>();
  async function read(): Promise<void> {
    let rest = '';
    for await (const chunk of response.body!.pipeThrough(
      new TextDecoderStream(),
    )) {
      const parts = (rest + chunk).split('\n\n');
      rest = parts.pop() ?? '';
      for (const part of parts) {
        const message = monitorMessageSchema.parse(
          JSON.parse(part.replace(/^data: /, '')),
        );
        messages.push(message);
        if (message.type !== 'alive') {
          message.attempts.forEach((attempt) =>
            attempts.set(attempt.inviteToken, attempt),
          );
        }
      }
    }
  }
  read().catch(() => undefined);
  await vi.waitFor(() => expect(messages).not.toEqual([]), 3000);
  return { messages, attempts, close: () => closing.abort() };
}

test('준비, 응시, 나감, 끝남을 구별하고 연 적이 없는 초대는 뺀다', async () => {
  await createSession('준비', { startedAt: null });
  await beat(await createSession('응시', { startedAt: ago(3600) }));
  await createSession('나감', { startedAt: ago(3600) });
  await createSession('끝남', { startedAt: ago(3600), endedAt: ago(60) });

  await registerInvite(db, reviewer, '없음');
  const board = await openBoard(['준비', '응시', '나감', '끝남', '없음']);
  board.close();

  expect(board.messages[0].type).toBe('snapshot');
  expect(
    Object.fromEntries(
      [...board.attempts].map(([inviteToken, { state }]) => [
        inviteToken,
        state,
      ]),
    ),
  ).toEqual({
    준비: 'preparing',
    응시: 'in-progress',
    나감: 'left',
    끝남: 'ended',
  });
  expect(board.attempts.get('응시')?.issues).toEqual([]);
});

test('같은 초대로 다시 준비하고 있어도 마지막으로 시작한 응시를 보여 준다', async () => {
  await createSession('여러 번', { startedAt: ago(7200), endedAt: ago(3600) });
  await createSession('여러 번', { startedAt: ago(5) });
  await createSession('여러 번', { startedAt: null });

  const board = await openBoard(['여러 번']);
  board.close();

  expect(board.attempts.get('여러 번')?.state).toBe('in-progress');
});

test('문제가 생기고 풀리면 바뀐 응시자만 이어서 보낸다', async () => {
  const troubled = await createSession('문제', { startedAt: ago(60) });
  await beat(troubled);
  await addPhone(troubled, ago(60));
  const fine = await createSession('정상', { startedAt: ago(60) });
  await beat(fine);
  await addPhone(fine, ago(1));
  const board = await openBoard(['문제', '정상']);
  const listIssues = () =>
    board.attempts.get('문제')?.issues.map(({ type }) => type);
  expect(listIssues()).toEqual(['phone-lost']);
  board.messages.length = 0;

  await beat(troubled, { isFaceAway: true });
  const event = {
    id: randomUUID(),
    sessionId: troubled,
    type: 'monitor-added',
    startedAt: ago(0),
  } as const;
  await db.insert(proctoringEvents).values(event);
  await vi.waitFor(
    () =>
      expect(listIssues()).toEqual(['phone-lost', 'monitor-added', 'no-face']),
    3000,
  );
  const since = board.attempts.get('문제')?.issues.at(-1)?.since;
  // 이어지는 동안에는 처음 사라진 시각을 지킨다.
  await beat(troubled, { isFaceAway: true });
  await db
    .update(proctoringEvents)
    .set({ endedAt: sql`now()` })
    .where(eq(proctoringEvents.id, event.id));
  await vi.waitFor(
    () => expect(listIssues()).toEqual(['phone-lost', 'no-face']),
    3000,
  );
  expect(board.attempts.get('문제')?.issues.at(-1)?.since).toBe(since);

  await beat(troubled, { isRecording: false });
  await vi.waitFor(
    () => expect(listIssues()).toEqual(['computer-lost', 'phone-lost']),
    3000,
  );
  board.close();
  for (const message of board.messages) {
    expect(
      message.type === 'alive' ||
        message.attempts.every(({ inviteToken }) => inviteToken === '문제'),
    ).toBe(true);
  }
});

test('사실이 바뀐 응시의 의심 장면만 다시 세고, 계산하지 못한 것은 보는 동안 채운다', async () => {
  const absent = Array.from({ length: 10 }, () => 0);
  const present = absent.map(() => 1);
  const id = await createSession('장면', { startedAt: ago(40) });
  await beat(id);
  await addSegment(id, 40, present);
  await addSegment(id, 30, absent);
  await addSegment(id, 20, absent);
  const status = app.get(StatusService);
  const summaries = app.get(FlagSummaryService);
  await status.markFactsChanged(id);
  await summaries.waitForIdle();
  const readStatus = async () => {
    const [saved] = await db
      .select()
      .from(proctoringStatuses)
      .where(eq(proctoringStatuses.sessionId, id));
    return saved;
  };
  const first = await readStatus();
  expect(first.flagsVersion).toBe(first.factsVersion);
  expect(first.lastFlag?.type).toBe('no-face');

  // 계산하던 서버가 꺼진 것처럼 사실의 버전만 앞서 있다.
  await db
    .update(proctoringStatuses)
    .set({ factsVersion: 5, flagCount: 0, lastFlag: null })
    .where(eq(proctoringStatuses.sessionId, id));
  const board = await openBoard(['장면']);
  expect(board.attempts.get('장면')?.flagCount).toBe(0);
  await vi.waitFor(
    () =>
      expect(board.attempts.get('장면')).toMatchObject({
        flagCount: first.flagCount,
        lastFlag: { type: 'no-face' },
      }),
    6000,
  );
  board.close();
});

test('판단한 장면은 확인할 것에서 빠지고, 영상을 폐기하면 모두 빠진다', async () => {
  const id = await createSession('판단', {
    startedAt: ago(600),
    endedAt: ago(10),
  });
  const addEvent = (start: number, end: number) =>
    db.insert(proctoringEvents).values({
      id: randomUUID(),
      sessionId: id,
      type: 'window-left',
      startedAt: ago(start),
      endedAt: ago(end),
    });
  await addEvent(500, 480);
  await addEvent(400, 390);
  // 이 컬럼이 생기기 전에 끝난 응시처럼 아직 묶지 않은 것도 보는 동안 채운다.
  await db.insert(proctoringStatuses).values({ sessionId: id });
  const board = await openBoard(['판단']);
  const findWindowLeft = () =>
    board.attempts
      .get('판단')
      ?.unjudgedScenes.find(({ type }) => type === 'window-left');
  await vi.waitFor(() => expect(findWindowLeft()?.count).toBe(2), 6000);
  const flags = (await app.get(ProctoringService).findJudgedFlags(id)) ?? [];
  const [longest, other] = flags.filter(({ type }) => type === 'window-left');
  expect(findWindowLeft()?.longest.key).toBe(longest.key);
  const response = await fetch(
    `${baseUrl}/sessions/${id}/flags/${encodeURIComponent(longest.key)}/verdict`,
    {
      method: 'PUT',
      headers: { cookie: reviewer.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ verdict: 'ok' }),
    },
  );
  expect(response.status).toBe(204);
  await vi.waitFor(
    () =>
      expect(findWindowLeft()).toMatchObject({
        count: 1,
        totalMs: 10_000,
        longest: { key: other.key },
      }),
    3000,
  );
  expect(board.attempts.get('판단')?.flagCount).toBe(flags.length);

  await db
    .update(proctoringSessions)
    .set({ filesDiscardReason: 'reviewed' })
    .where(eq(proctoringSessions.id, id));
  await vi.waitFor(
    () =>
      expect(board.attempts.get('판단')).toMatchObject({
        unjudgedScenes: [],
        areFilesClosed: true,
        flagCount: flags.length,
      }),
    3000,
  );
  board.close();
}, 15_000);

test('그 순간의 영상과 얼굴 사진을 찾고, 올리지 않았거나 폐기한 것은 주지 않는다', async () => {
  const id = await createSession('정지', { startedAt: ago(100) });
  const at = ago(50);
  const addVideo = async (
    channel: 'camera' | 'screen' | 'phone',
    beforeMs: number,
    changes: Partial<typeof proctoringSegments.$inferInsert> = {},
  ) => {
    const segmentId = randomUUID();
    await db.insert(proctoringSegments).values({
      id: segmentId,
      sessionId: id,
      channel,
      mimeType: 'video/webm',
      byteSize: 1,
      startedAt: new Date(+at - beforeMs),
      durationMs: 10_000,
      uploadedAt: ago(0),
      ...changes,
    });
    return segmentId;
  };
  await addVideo('camera', 10_000);
  const camera = await addVideo('camera', 4000);
  await addVideo('camera', -1);
  await addVideo('phone', 9000);
  const phone = await addVideo('phone', 0);
  await addVideo('screen', 4000, { uploadedAt: null });
  const face = {
    id: randomUUID(),
    sessionId: id,
    kind: 'face',
    mimeType: 'image/jpeg',
    byteSize: 1,
  } as const;
  await db.insert(proctoringPhotos).values(face);
  const read = (
    cookie = reviewer.cookie,
    path = `invites/${encodeURIComponent('정지')}/stills?at=${at.toISOString()}`,
  ) => fetch(`${baseUrl}/${path}`, { headers: { cookie }, redirect: 'manual' });
  const readStills = async () =>
    stillsSchema.parse(await (await read()).json());

  expect(await readStills()).toEqual({
    sessionId: id,
    facePhotoId: null,
    segments: [
      { id: camera, channel: 'camera', offsetMs: 4000 },
      { id: phone, channel: 'phone', offsetMs: 0 },
    ],
  });
  await db
    .update(proctoringPhotos)
    .set({ uploadedAt: ago(0) })
    .where(eq(proctoringPhotos.id, face.id));
  expect((await readStills()).facePhotoId).toBe(face.id);

  const still = `sessions/${id}/segments/${camera}/still`;
  expect((await read(undefined, still)).status).toBe(302);
  const stranger = await createReviewer(db);
  expect((await read(stranger.cookie)).status).toBe(404);
  expect((await read(stranger.cookie, still)).status).toBe(404);
  expect((await read('')).status).toBe(401);

  await db
    .update(proctoringSessions)
    .set({ filesDiscardReason: 'reviewed' })
    .where(eq(proctoringSessions.id, id));
  expect((await read()).status).toBe(410);
  expect((await read(undefined, still)).status).toBe(410);
});

test('더 오래된 사실로 계산한 요약은 새것을 덮어쓰지 않는다', async () => {
  const id = await createSession('순서', { startedAt: ago(10) });
  const status = app.get(StatusService);
  const flag = {
    type: 'window-left',
    startedAt: ago(5).toISOString(),
    endedAt: ago(1).toISOString(),
  } as const;
  await status.saveFlags(id, 2, [flag], []);
  await status.saveFlags(id, 1, [], []);

  const [saved] = await db
    .select()
    .from(proctoringStatuses)
    .where(eq(proctoringStatuses.sessionId, id));
  expect(saved).toMatchObject({ flagsVersion: 2, flagCount: 1 });
});

test('초대를 넣지 않으면 400으로, 로그인하지 않으면 401로 거절한다', async () => {
  expect((await watch([])).status).toBe(400);
  const response = await fetch(`${baseUrl}/monitor/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteTokens: ['1-a'] }),
  });
  expect(response.status).toBe(401);
});
