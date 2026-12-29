import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type FalsePositiveRate,
  falsePositiveRatesSchema,
  type ProctoringRecord,
  proctoringRecordSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringEvents,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../../identity/access-token.js';
import {
  createMember,
  type Member,
  testKeys,
  createReviewer,
  type Reviewer,
  registerInvite,
} from '../../identity/members.fixture.js';
import { RecordingStorage } from '../recording-storage.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../separate-tables.fixture.js';
import {
  createAccessToken,
  getAccessCookieName,
  hashAccessToken,
} from '../session-access.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000);

let app: INestApplication;
let db: Database;
let tables: SeparateTables;
let baseUrl: string;
/** 담당자로 로그인한 브라우저 */
let reviewer: Reviewer;
/** 로그인한 응시자 */
let member: Member;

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
  await app.get(RecordingStorage).createLocalBucket();
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  member = await createMember(db);
  reviewer = await createReviewer(db);
});

afterAll(async () => {
  await app.close();
  await tables.drop();
});

interface Attempt {
  readonly id: string;
  readonly inviteToken: string | null;
  send(method: string, path: string, body?: unknown): Promise<Response>;
}

/** 09:00부터 10분 동안 응시한 기록을 만든다. */
async function createAttempt({
  mode = 'exam',
  endedAt = at(600),
}: {
  mode?: 'exam' | 'practice';
  endedAt?: Date | null;
} = {}): Promise<Attempt> {
  const accessToken = createAccessToken();
  const inviteToken = mode === 'exam' ? `test-${randomUUID()}` : null;
  if (inviteToken !== null) {
    await registerInvite(db, reviewer, inviteToken);
  }
  const [{ id }] = await db
    .insert(proctoringSessions)
    .values({
      mode,
      problemId: '1003',
      inviteToken,
      userId: member.id,
      accessTokenHash: hashAccessToken(accessToken),
      startedAt: at(0),
      endedAt,
      expiresAt: sql`now() + interval '1 day'`,
      filesExpireAt: sql`now() + interval '1 day'`,
    })
    .returning({ id: proctoringSessions.id });
  return {
    id,
    inviteToken,
    send: (method, path, body) =>
      fetch(`${baseUrl}/sessions/${id}${path}`, {
        method,
        headers: {
          cookie: `${getAccessCookieName(id)}=${accessToken}; ${member.cookie}`,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
  };
}

async function addCamera(
  sessionId: string,
  startSeconds: number,
  changes: Partial<typeof proctoringSegments.$inferInsert> = {},
): Promise<string> {
  const id = randomUUID();
  await db.insert(proctoringSegments).values({
    id,
    sessionId,
    channel: 'camera',
    mimeType: 'video/webm',
    byteSize: 1,
    startedAt: at(startSeconds),
    durationMs: 10_000,
    uploadedAt: at(startSeconds + 11),
    ...changes,
  });
  return id;
}

const createEvent = (start: number, end: number | null) => ({
  id: randomUUID(),
  type: 'window-left',
  startedAt: at(start).toISOString(),
  endedAt: end === null ? null : at(end).toISOString(),
});

async function readForReviewer({
  inviteToken,
}: Attempt): Promise<ProctoringRecord> {
  const response = await fetch(`${baseUrl}/invites/${inviteToken}/record`, {
    headers: { cookie: reviewer.cookie },
  });
  return proctoringRecordSchema.parse(await response.json());
}

function judge(sessionId: string, flagKey: string, verdict: string) {
  return fetch(
    `${baseUrl}/sessions/${sessionId}/flags/${encodeURIComponent(flagKey)}/verdict`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: reviewer.cookie },
      body: JSON.stringify({ verdict }),
    },
  );
}

const summarize = ({ flags }: Pick<ProctoringRecord, 'flags'>) =>
  flags
    .filter(({ type }) => type !== 'recording-gap')
    .map(({ type, startedAt, endedAt }) => [
      type,
      (Date.parse(startedAt) - START) / 1000,
      (Date.parse(endedAt) - START) / 1000,
    ]);

test('벗어난 때와 돌아온 때를 따로 보내도 한 장면이 된다', async () => {
  const attempt = await createAttempt();
  const opened = createEvent(10, null);
  const closed = { ...opened, endedAt: at(15).toISOString() };

  expect((await attempt.send('POST', '/events', opened)).status).toBe(204);
  expect(summarize(await readForReviewer(attempt))).toEqual([
    ['window-left', 10, 600],
  ]);
  expect((await attempt.send('POST', '/events', closed)).status).toBe(204);
  // 응답을 받지 못해 다시 보내거나 순서가 바뀌어도 끝난 시각이 남는다.
  await attempt.send('POST', '/events', closed);
  await attempt.send('POST', '/events', opened);
  expect(summarize(await readForReviewer(attempt))).toEqual([
    ['window-left', 10, 15],
  ]);
});

test('다른 감독의 사건을 바꾸거나 시험 밖의 사건을 보낼 수 없다', async () => {
  const attempt = await createAttempt();
  const other = await createAttempt();
  const event = createEvent(10, null);
  await attempt.send('POST', '/events', event);

  await other.send('POST', '/events', { ...event, endedAt: event.startedAt });
  const [saved] = await db
    .select({ endedAt: proctoringEvents.endedAt })
    .from(proctoringEvents)
    .where(eq(proctoringEvents.id, event.id));
  expect(saved.endedAt).toBeNull();

  const anonymous = await fetch(`${baseUrl}/sessions/${attempt.id}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(event),
  });
  expect(anonymous.status).toBe(404);
  const late = await attempt.send('POST', '/events', createEvent(601, 610));
  expect(late.status).toBe(410);
  const reversed = await attempt.send('POST', '/events', createEvent(20, 10));
  expect(reversed.status).toBe(400);
});

test('얼굴 수로 장면을 만들고, 세지 못한 구간은 따로 알린다', async () => {
  const attempt = await createAttempt();
  await addCamera(attempt.id, 0, {
    faceCounts: [1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
  });
  await addCamera(attempt.id, 10, {
    faceCounts: [0, 0, 0, 0, 0, 2, 2, 2, 2, 1],
  });
  await addCamera(attempt.id, 20, {
    faceCounts: [1, 1, 1, 1, null, null, null, null, null, null],
  });
  await addCamera(attempt.id, 30);

  const record = await readForReviewer(attempt);
  expect(summarize(record)).toEqual([
    ['no-face', 4, 15],
    ['multiple-faces', 15, 19],
  ]);
  expect(record.uncheckedFaces).toEqual([
    { startedAt: at(24).toISOString(), endedAt: at(40).toISOString() },
  ]);
});

test('담당자의 판단이 남고 바꿀 수 있으며, 응시자에게는 보이지 않는다', async () => {
  const attempt = await createAttempt();
  await attempt.send('POST', '/events', createEvent(10, 15));
  const key = `window-left:${at(10).toISOString()}`;
  const readVerdict = async () =>
    (await readForReviewer(attempt)).flags.find((flag) => flag.key === key)
      ?.verdict;
  expect(await readVerdict()).toBeNull();

  expect((await judge(attempt.id, key, 'suspicious')).status).toBe(204);
  expect(await readVerdict()).toBe('suspicious');
  expect((await judge(attempt.id, key, 'ok')).status).toBe(204);
  expect(await readVerdict()).toBe('ok');

  const own = await attempt.send('GET', '/record');
  const { flags } = proctoringRecordSchema.parse(await own.json());
  expect(flags.map(({ verdict }) => verdict)).not.toContain('ok');

  expect((await judge(attempt.id, 'window-left:없음', 'ok')).status).toBe(404);
  expect((await judge(attempt.id, key, 'maybe')).status).toBe(400);
});

test('늦게 온 조각으로 장면이 바뀌어도 판단이 남고 오탐률에 한 번만 들어간다', async () => {
  const attempt = await createAttempt();
  const absent = Array<number>(10).fill(0);
  await addCamera(attempt.id, 0, {
    faceCounts: [...Array(7).fill(1), ...absent.slice(7)],
  });
  await addCamera(attempt.id, 20, { faceCounts: absent });
  await addCamera(attempt.id, 30, { faceCounts: absent });
  const readNoFace = async () =>
    (await readForReviewer(attempt)).flags
      .filter(({ type }) => type === 'no-face')
      .map(({ startedAt, verdict }) => [
        (Date.parse(startedAt) - START) / 1000,
        verdict,
      ]);
  const countNoFace = async () => {
    const response = await fetch(`${baseUrl}/flags/false-positive-rates`, {
      headers: { cookie: reviewer.cookie },
    });
    const { rates } = falsePositiveRatesSchema.parse(await response.json());
    const rate = rates.find(({ type }) => type === 'no-face');
    return [rate?.judgedCount ?? 0, rate?.okCount ?? 0];
  };
  const [judgedBefore, okBefore] = await countNoFace();
  await judge(attempt.id, `no-face:${at(20).toISOString()}`, 'suspicious');
  expect(await readNoFace()).toEqual([[20, 'suspicious']]);

  await addCamera(attempt.id, 10, { faceCounts: absent });
  expect(await readNoFace()).toEqual([[7, 'suspicious']]);
  expect(await countNoFace()).toEqual([judgedBefore + 1, okBefore]);

  // 바뀐 장면을 다시 판단하면 이어받은 판단 대신 새 판단이 남는다.
  const key = `no-face:${at(7).toISOString()}`;
  expect((await judge(attempt.id, key, 'ok')).status).toBe(204);
  expect(await readNoFace()).toEqual([[7, 'ok']]);
  expect(await countNoFace()).toEqual([judgedBefore + 1, okBefore + 1]);
});

test('녹화가 끊긴 장면의 앞부분 영상이 늦게 와도 판단과 오탐률에 남는다', async () => {
  const attempt = await createAttempt({ endedAt: at(60) });
  const readGap = async () => {
    const { flags } = await readForReviewer(attempt);
    return flags
      .filter(({ channel }) => channel === 'camera')
      .map(({ key, startedAt, verdict }) => ({
        key,
        seconds: (Date.parse(startedAt) - START) / 1000,
        verdict,
      }));
  };
  const countGaps = async () => {
    const response = await fetch(`${baseUrl}/flags/false-positive-rates`, {
      headers: { cookie: reviewer.cookie },
    });
    const { rates } = falsePositiveRatesSchema.parse(await response.json());
    return rates.find(({ type }) => type === 'recording-gap')?.judgedCount ?? 0;
  };
  const before = await countGaps();
  const [gap] = await readGap();
  expect((await judge(attempt.id, gap.key, 'ok')).status).toBe(204);
  expect(await countGaps()).toBe(before + 1);

  await addCamera(attempt.id, 0);

  expect(await readGap()).toMatchObject([{ seconds: 10, verdict: 'ok' }]);
  expect(await countGaps()).toBe(before + 1);
});

test('연습의 장면은 판단하지 않는다', async () => {
  const attempt = await createAttempt({ mode: 'practice' });
  await attempt.send('POST', '/events', createEvent(10, 15));
  const key = `window-left:${at(10).toISOString()}`;
  // 연습은 초대가 없어 어느 기업의 담당자도 볼 수 없다.
  expect((await judge(attempt.id, key, 'ok')).status).toBe(404);
});

test('판단한 장면 중 문제 없음의 비율을 종류별로 계산한다', async () => {
  const readRates = async () => {
    const response = await fetch(`${baseUrl}/flags/false-positive-rates`, {
      headers: { cookie: reviewer.cookie },
    });
    const { rates } = falsePositiveRatesSchema.parse(await response.json());
    return new Map(rates.map((rate) => [rate.type, rate]));
  };
  const before = await readRates();
  // 다른 테스트도 판단을 남기므로 늘어난 만큼만 본다.
  const countAdded = (
    after: ReadonlyMap<string, FalsePositiveRate>,
    type: FalsePositiveRate['type'],
  ) => [
    (after.get(type)?.judgedCount ?? 0) - (before.get(type)?.judgedCount ?? 0),
    (after.get(type)?.okCount ?? 0) - (before.get(type)?.okCount ?? 0),
  ];

  const attempt = await createAttempt();
  const event = createEvent(10, null);
  await attempt.send('POST', '/events', event);
  await attempt.send('POST', '/events', createEvent(20, 25));
  await addCamera(attempt.id, 40, { faceCounts: Array(10).fill(2) });
  await judge(attempt.id, `window-left:${at(10).toISOString()}`, 'ok');
  await judge(attempt.id, `window-left:${at(20).toISOString()}`, 'suspicious');
  await judge(attempt.id, `multiple-faces:${at(40).toISOString()}`, 'ok');

  const judged = await readRates();
  expect(countAdded(judged, 'window-left')).toEqual([2, 1]);
  expect(countAdded(judged, 'multiple-faces')).toEqual([1, 1]);

  // 늦게 온 소식으로 장면이 아니게 되면 그 판단은 세지 않는다.
  await attempt.send('POST', '/events', {
    ...event,
    endedAt: at(11).toISOString(),
  });
  expect(countAdded(await readRates(), 'window-left')).toEqual([1, 0]);
});

test('영상을 폐기하면 얼굴을 비교한 장면과 그 판단만 빠지고, 나머지 장면과 오탐률은 같으며, 판단은 더 바꿀 수 없다', async () => {
  const readRates = async () => {
    const response = await fetch(`${baseUrl}/flags/false-positive-rates`, {
      headers: { cookie: reviewer.cookie },
    });
    return falsePositiveRatesSchema.parse(await response.json());
  };
  const attempt = await createAttempt({ endedAt: at(120) });
  await attempt.send('POST', '/events', createEvent(5, 12));
  await attempt.send('POST', '/events', {
    ...createEvent(15, null),
    type: 'monitor-added',
  });
  await addCamera(attempt.id, 0, { faceCounts: Array(10).fill(2) });
  await addCamera(attempt.id, 20, { faceCounts: Array(10).fill(0) });
  await addCamera(attempt.id, 30, { faceCounts: Array(10).fill(0) });
  for (const second of [60, 70, 80]) {
    await addCamera(attempt.id, second, {
      faceCounts: Array(10).fill(1),
      faceSimilarity: 0.1,
    });
  }
  await addCamera(attempt.id, 40);
  const windowLeft = `window-left:${at(5).toISOString()}`;
  const noFace = `no-face:${at(20).toISOString()}`;
  await judge(attempt.id, windowLeft, 'suspicious');
  await judge(attempt.id, noFace, 'ok');
  const ratesWithoutFace = await readRates();
  await judge(attempt.id, `different-face:${at(60).toISOString()}`, 'ok');
  const before = await readForReviewer(attempt);
  expect(await readRates()).not.toEqual(ratesWithoutFace);
  const remaining = before.flags.filter(
    ({ type }) => type !== 'different-face',
  );
  expect(remaining).toHaveLength(before.flags.length - 1);
  // 종류마다 하나는 있어야 비교하는 뜻이 있다.
  expect(new Set(before.flags.map(({ type }) => type)).size).toBe(6);
  expect(before.comparedFaceCount).toBe(3);

  const completed = await fetch(
    `${baseUrl}/sessions/${attempt.id}/complete-review`,
    { method: 'POST', headers: { cookie: reviewer.cookie } },
  );
  expect(completed.status).toBe(204);

  const after = await readForReviewer(attempt);
  expect(after.files).toMatchObject({ status: 'deleted', reason: 'reviewed' });
  expect(after.flags).toEqual(remaining);
  expect(after.comparedFaceCount).toBe(0);
  expect(after.gaps).toEqual(before.gaps);
  expect(after.segments).toEqual(before.segments);
  expect(await readRates()).toEqual(ratesWithoutFace);
  expect(before.uncheckedFaces).toHaveLength(1);
  expect(after.uncheckedFaces).toEqual(before.uncheckedFaces);

  expect((await judge(attempt.id, noFace, 'suspicious')).status).toBe(410);
  expect((await readForReviewer(attempt)).flags).toEqual(remaining);
});

test('3초가 안 되는 이탈도 세 번 되풀이하면 한 장면으로 판단하고, 더 되풀이해도 판단이 남는다', async () => {
  const attempt = await createAttempt();
  const leave = (start: number) =>
    attempt.send('POST', '/events', createEvent(start, start + 2));
  const readRepeated = async () =>
    (await readForReviewer(attempt)).flags
      .filter(({ type }) => type === 'window-left')
      .map(({ repeats, verdict }) => [repeats?.length, verdict]);
  await leave(10);
  await leave(60);
  expect(await readRepeated()).toEqual([]);
  await leave(120);
  expect(await readRepeated()).toEqual([[3, null]]);

  const key = `window-left:repeated:${at(10).toISOString()}`;
  expect((await judge(attempt.id, key, 'suspicious')).status).toBe(204);
  await leave(200);
  expect(await readRepeated()).toEqual([[4, 'suspicious']]);
  // 5분이 지난 뒤에 다시 되풀이하면 새로 판단해야 한다.
  await leave(400);
  await leave(420);
  await leave(440);
  expect(await readRepeated()).toEqual([
    [4, 'suspicious'],
    [3, null],
  ]);
});
