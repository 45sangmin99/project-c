import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  falsePositiveRatesSchema,
  proctoringSessionSchema,
} from '@project-c/contracts';
import {
  type Database,
  memberships,
  proctoringSessions,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../../identity/access-token.js';
import {
  createInvite,
  createMember,
  createReviewer,
  type Member,
  type Reviewer,
  testKeys,
} from '../../identity/members.fixture.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

let app: INestApplication;
let db: Database;
let baseUrl: string;
let applicant: Member;
let reviewer: Reviewer;
/** 다른 기업의 담당자 */
let outsider: Reviewer;

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  db = app.get<Database>(DATABASE);
  applicant = await createMember(db);
  reviewer = await createReviewer(db);
  outsider = await createReviewer(db);
});

afterAll(async () => {
  await app.close();
});

/** 응답을 다 기다리지 않는다. 현황판은 끝나지 않는 응답이다. */
async function send(
  method: string,
  path: string,
  cookie: string,
  body?: unknown,
): Promise<number> {
  const closing = new AbortController();
  const { status } = await fetch(`${baseUrl}${path}`, {
    method,
    redirect: 'manual',
    headers: { cookie, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: closing.signal,
  });
  closing.abort();
  return status;
}

async function startExam() {
  const inviteToken = await createInvite(db, applicant, {
    organizationId: reviewer.organizationId,
  });
  const response = await fetch(`${baseUrl}/sessions`, {
    method: 'POST',
    headers: { cookie: applicant.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'exam', problemId: '1003', inviteToken }),
  });
  const { id } = proctoringSessionSchema.parse(await response.json());
  await db
    .update(proctoringSessions)
    .set({
      startedAt: sql`now()`,
      endedAt: sql`now()`,
      filesExpireAt: sql`now() + interval '1 day'`,
    })
    .where(eq(proctoringSessions.id, id));
  const ownCookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
  return { id, inviteToken, ownCookie };
}

/** 담당자만 부를 수 있는 주소 */
const createPaths = (
  sessionId: string,
  inviteToken: string,
): [string, string, unknown?][] => [
  ['GET', `/invites/${inviteToken}/record`],
  ['GET', `/invites/${inviteToken}/photos`],
  ['POST', '/monitor/stream', { inviteTokens: [inviteToken] }],
  ['PUT', `/sessions/${sessionId}/flags/key/verdict`, { verdict: 'ok' }],
  ['POST', `/sessions/${sessionId}/complete-review`],
];

test('로그인하지 않으면 401, 다른 기업의 담당자나 응시자 본인이면 404로 거절한다', async () => {
  const { id, inviteToken, ownCookie } = await startExam();
  for (const [method, path, body] of createPaths(id, inviteToken)) {
    expect(await send(method, path, '', body), path).toBe(401);
    expect(await send(method, path, ownCookie, body), path).toBe(401);
    for (const cookie of [
      outsider.cookie,
      applicant.cookie,
      `${ownCookie}; ${applicant.cookie}`,
    ]) {
      expect(await send(method, path, cookie, body), path).toBe(404);
    }
  }
});

test('그 시험을 낸 기업의 담당자는 볼 수 있고, 담당자에서 빠지면 바로 볼 수 없다', async () => {
  const { id, inviteToken } = await startExam();
  const [record, photos, stream, verdict, review] = createPaths(
    id,
    inviteToken,
  );
  const colleague = await createMember(db);
  expect(await send(record[0], record[1], colleague.cookie)).toBe(404);
  await db.insert(memberships).values({
    organizationId: reviewer.organizationId,
    userId: colleague.id,
  });
  for (const [method, path, body] of [record, photos, stream]) {
    expect(await send(method, path, colleague.cookie, body), path).toBe(200);
  }
  // 권한은 통과하고, 없는 장면이라서 404다. 본문이 틀리면 400으로 구별된다.
  expect(
    await send(verdict[0], verdict[1], colleague.cookie, { verdict: '틀림' }),
  ).toBe(400);
  expect(await send(review[0], review[1], colleague.cookie)).toBe(204);

  await db.delete(memberships).where(eq(memberships.userId, colleague.id));
  expect(await send(record[0], record[1], colleague.cookie)).toBe(404);
});

test('현황판의 목록에 다른 기업의 초대가 하나라도 섞이면 모두 거절한다', async () => {
  const { inviteToken } = await startExam();
  const other = await createInvite(db, applicant, {
    organizationId: outsider.organizationId,
  });
  const watch = (inviteTokens: string[]) =>
    send('POST', '/monitor/stream', reviewer.cookie, { inviteTokens });
  expect(await watch([inviteToken, inviteToken])).toBe(200);
  expect(await watch([inviteToken, other])).toBe(404);
  expect(await watch([inviteToken, randomUUID()])).toBe(404);
  expect(await watch([])).toBe(400);
});

test('오탐률은 자기 기업의 지원자만 센다', async () => {
  const response = await fetch(`${baseUrl}/flags/false-positive-rates`, {
    headers: { cookie: outsider.cookie },
  });
  const { rates } = falsePositiveRatesSchema.parse(await response.json());
  expect(rates.every(({ judgedCount }) => judgedCount === 0)).toBe(true);
  expect(await send('GET', '/flags/false-positive-rates', '')).toBe(401);
});
