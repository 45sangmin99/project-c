import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type Database,
  proctoringEvents,
  proctoringSessions,
} from '@project-c/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  testKeys,
  createReviewer,
  type Reviewer,
  registerInvite,
} from '../identity/members.fixture.js';
import {
  createSeparateTables,
  type SeparateTables,
} from './separate-tables.fixture.js';
import { getAccessCookieName, hashAccessToken } from './session-access.js';

// 요청으로 받은 값이 쿼리의 문법으로 해석되지 않는지 본다. 로컬 PostgreSQL이 필요하다.

const ATTACKS = [
  "' or '1'='1",
  "1-a'; delete from proctoring_sessions; --",
  "1-a') or true --",
  '"; drop table proctoring_sessions cascade; --',
  "\\'; select pg_sleep(5); --",
  "$1' || (select invite_token from proctoring_sessions limit 1) || '",
  '{1-a,비밀}',
  '%',
];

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

async function createSession(inviteToken: string): Promise<string> {
  await registerInvite(db, reviewer, inviteToken);
  const [{ id }] = await db
    .insert(proctoringSessions)
    .values({
      mode: 'exam',
      problemId: '1003',
      inviteToken,
      accessTokenHash: hashAccessToken('token'),
      startedAt: sql`now()`,
      expiresAt: sql`now() + interval '1 day'`,
      filesExpireAt: sql`now() + interval '1 day'`,
    })
    .returning({ id: proctoringSessions.id });
  return id;
}

const send = (
  method: string,
  path: string,
  cookie: string,
  body?: unknown,
): Promise<Response> =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { cookie, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** 현황판을 열어 처음 받은 응시자의 초대 토큰 */
async function readTokens(inviteTokens: string[]): Promise<string[]> {
  const response = await send('POST', '/monitor/stream', reviewer.cookie, {
    inviteTokens,
  });
  expect(response.status).toBe(200);
  const reader = response.body!.getReader();
  const { value } = await reader.read();
  await reader.cancel();
  const { attempts } = JSON.parse(
    new TextDecoder().decode(value).replace(/^data: /, ''),
  ) as { attempts: { inviteToken: string }[] };
  return attempts.map(({ inviteToken }) => inviteToken).toSorted();
}

test('초대 토큰에 넣은 SQL은 글자로만 비교해, 다른 응시자를 보여 주거나 지우지 않는다', async () => {
  await createSession('비밀');
  // 권한이 없는 초대의 목록은 문법으로 해석되어 통과하지 않는다.
  const denied = await send('POST', '/monitor/stream', reviewer.cookie, {
    inviteTokens: ATTACKS,
  });
  expect(denied.status).toBe(404);
  for (const attack of ATTACKS) {
    await registerInvite(db, reviewer, attack);
  }
  expect(await readTokens(ATTACKS)).toEqual([]);
  for (const attack of ATTACKS) {
    const token = encodeURIComponent(attack);
    for (const path of [`/invites/${token}/record`, `/invites/${token}/photos`])
      expect((await send('GET', path, reviewer.cookie)).status, attack).toBe(
        404,
      );
  }

  // 같은 글자로 만든 초대는 정확히 그것만 찾는다.
  await Promise.all(ATTACKS.map(createSession));
  expect(await readTokens([ATTACKS[0], '비밀'])).toEqual(
    [ATTACKS[0], '비밀'].toSorted(),
  );
  expect(await db.$count(proctoringSessions)).toBe(ATTACKS.length + 1);
});

test('감독의 ID, 신호, 사건, 장면의 이름에 넣은 SQL도 실행하지 않는다', async () => {
  const id = await createSession('응시');
  const cookie = `${getAccessCookieName(id)}=token`;
  const count = await db.$count(proctoringSessions);
  for (const attack of ATTACKS) {
    const inPath = encodeURIComponent(attack);
    const statuses = await Promise.all([
      send('POST', `/sessions/${inPath}/heartbeat`, cookie, {
        isRecording: true,
        isFaceAway: false,
      }),
      send('POST', `/sessions/${id}/heartbeat`, cookie, {
        isRecording: attack,
        isFaceAway: attack,
      }),
      send('POST', `/sessions/${id}/events`, cookie, {
        id: randomUUID(),
        type: attack,
        startedAt: attack,
        endedAt: null,
      }),
      send('PUT', `/sessions/${id}/flags/${inPath}/verdict`, reviewer.cookie, {
        verdict: 'ok',
      }),
    ]).then((responses) => responses.map(({ status }) => status));
    expect(statuses, attack).toEqual([404, 400, 400, 404]);
  }
  expect(await db.$count(proctoringSessions)).toBe(count);
  expect(await db.$count(proctoringEvents)).toBe(0);
});

test('쿼리가 실패해도 넣은 값을 응답이나 서버 기록에 남기지 않는다', async () => {
  const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);
  const secret = `secret-${randomUUID()}`;
  await registerInvite(db, reviewer, secret);
  await db.execute(
    sql`alter table proctoring_sessions rename column invite_token to moved`,
  );
  try {
    const response = await send(
      'GET',
      `/invites/${secret}/record`,
      reviewer.cookie,
    );
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('proctoring_sessions');
  } finally {
    await db.execute(
      sql`alter table proctoring_sessions rename column moved to invite_token`,
    );
  }
  const logged = log.mock.calls
    .flat()
    .map((value) => (value instanceof Error ? value.stack : String(value)))
    .join();
  log.mockRestore();
  expect(logged).toContain('invite_token');
  expect(logged).not.toContain(secret);
});
