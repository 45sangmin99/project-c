import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type MonitoredAttempt,
  monitoredAttemptsSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringEvents,
  proctoringPhones,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import { createReviewerHeaders } from '../reviewer/reviewer-headers.fixture.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../separate-tables.fixture.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

let app: INestApplication;
let db: Database;
let tables: SeparateTables;
let baseUrl: string;
let reviewer: { readonly cookie: string };

beforeAll(async () => {
  tables = await createSeparateTables();
  ({ db } = tables);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useValue(db)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  reviewer = await createReviewerHeaders(app);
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

async function addSegments(
  sessionId: string,
  secondsAgo: number,
  faceCounts: number[] | null = Array.from({ length: 10 }, () => 1),
): Promise<void> {
  await db.insert(proctoringSegments).values(
    (['camera', 'screen'] as const).map((channel) => ({
      id: randomUUID(),
      sessionId,
      channel,
      mimeType: 'video/webm',
      byteSize: 1,
      startedAt: ago(secondsAgo),
      durationMs: 10_000,
      uploadedAt: ago(secondsAgo - 10),
      faceCounts: channel === 'camera' ? faceCounts : null,
    })),
  );
}

const addPhone = (sessionId: string, seenAt: Date | null) =>
  db
    .insert(proctoringPhones)
    .values({ sessionId, accessTokenHash: randomUUID(), seenAt });

async function find(inviteTokens: string[]): Promise<MonitoredAttempt[]> {
  const response = await fetch(`${baseUrl}/monitor`, {
    method: 'POST',
    headers: { ...reviewer, 'content-type': 'application/json' },
    body: JSON.stringify({ inviteTokens }),
  });
  expect(response.status).toBe(200);
  return monitoredAttemptsSchema.parse(await response.json()).attempts;
}

test('준비, 응시, 나감, 끝남을 구별하고 연 적이 없는 초대는 뺀다', async () => {
  await createSession('준비', { startedAt: null });
  const ongoing = await createSession('응시', { startedAt: ago(20) });
  await addSegments(ongoing, 20);
  await addSegments(ongoing, 10);
  await createSession('나감', { startedAt: ago(3600) });
  await createSession('끝남', { startedAt: ago(3600), endedAt: ago(60) });

  const attempts = await find(['준비', '응시', '나감', '끝남', '없음']);

  expect(
    Object.fromEntries(
      attempts.map(({ inviteToken, state }) => [inviteToken, state]),
    ),
  ).toEqual({
    준비: 'preparing',
    응시: 'in-progress',
    나감: 'left',
    끝남: 'ended',
  });
  expect(attempts.find(({ state }) => state === 'in-progress')).toMatchObject({
    issues: [],
    flagCount: 0,
    lastFlag: null,
  });
});

test('같은 초대로 다시 준비하고 있어도 마지막으로 시작한 응시를 보여 준다', async () => {
  await createSession('여러 번', { startedAt: ago(7200), endedAt: ago(3600) });
  await createSession('여러 번', { startedAt: ago(30) });
  await createSession('여러 번', { startedAt: null });

  expect(await find(['여러 번'])).toMatchObject([{ state: 'in-progress' }]);
});

test('응시자마다 지금 이어지는 문제와 의심 장면을 섞지 않고 돌려준다', async () => {
  const left = await createSession('이탈', { startedAt: ago(30) });
  await addSegments(left, 30);
  await addSegments(
    left,
    20,
    Array.from({ length: 10 }, () => 0),
  );
  await addPhone(left, ago(60));
  await db.insert(proctoringEvents).values([
    {
      id: randomUUID(),
      sessionId: left,
      type: 'window-left',
      startedAt: ago(28),
      endedAt: ago(20),
    },
    {
      id: randomUUID(),
      sessionId: left,
      type: 'window-left',
      startedAt: ago(15),
    },
  ]);
  const fine = await createSession('정상', { startedAt: ago(20) });
  await addSegments(fine, 20);
  await addSegments(fine, 10);
  await addPhone(fine, ago(1));

  const attempts = await find(['이탈', '정상']);
  const [first, second] = ['이탈', '정상'].map((token) =>
    attempts.find(({ inviteToken }) => inviteToken === token),
  );

  expect(first?.issues).toEqual(['phone-lost', 'window-left', 'no-face']);
  expect(first?.flagCount).toBeGreaterThanOrEqual(2);
  expect(first?.lastFlag?.type).toBe('window-left');
  expect(second?.issues).toEqual([]);
});

test('초대를 하나도 넣지 않으면 400으로 거절한다', async () => {
  const response = await fetch(`${baseUrl}/monitor`, {
    method: 'POST',
    headers: { ...reviewer, 'content-type': 'application/json' },
    body: JSON.stringify({ inviteTokens: [] }),
  });

  expect(response.status).toBe(400);
});
