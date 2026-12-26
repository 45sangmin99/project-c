import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type FalsePositiveRate,
  falsePositiveRatesSchema,
  faceFlagsSchema,
  type ProctoringRecord,
  proctoringRecordSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringEvents,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import {
  createAccessToken,
  getAccessCookieName,
  hashAccessToken,
} from '../session-access.js';
import { type Analysis, takeSegments } from './analysis-queue.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000);

let app: INestApplication;
let db: Database;
let baseUrl: string;
const sessionIds: string[] = [];

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  db = app.get<Database>(DATABASE);
});

afterAll(async () => {
  await db
    .delete(proctoringSessions)
    .where(inArray(proctoringSessions.id, sessionIds));
  await app.close();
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
  const [{ id }] = await db
    .insert(proctoringSessions)
    .values({
      mode,
      problemId: '1003',
      inviteToken,
      accessTokenHash: hashAccessToken(accessToken),
      startedAt: at(0),
      endedAt,
      expiresAt: sql`now() + interval '1 day'`,
    })
    .returning({ id: proctoringSessions.id });
  sessionIds.push(id);
  return {
    id,
    inviteToken,
    send: (method, path, body) =>
      fetch(`${baseUrl}/sessions/${id}${path}`, {
        method,
        headers: {
          cookie: `${getAccessCookieName(id)}=${accessToken}`,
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
  const response = await fetch(`${baseUrl}/invites/${inviteToken}/record`);
  return proctoringRecordSchema.parse(await response.json());
}

function judge(sessionId: string, flagKey: string, verdict: string) {
  return fetch(
    `${baseUrl}/sessions/${sessionId}/flags/${encodeURIComponent(flagKey)}/verdict`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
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
  await addCamera(attempt.id, 20, { analysisFailures: 3 });
  await addCamera(attempt.id, 30);

  const record = await readForReviewer(attempt);
  expect(summarize(record)).toEqual([
    ['no-face', 4, 15],
    ['multiple-faces', 15, 19],
  ]);
  expect(record.uncheckedFaces).toEqual([
    {
      startedAt: at(20).toISOString(),
      endedAt: at(30).toISOString(),
      isPending: false,
    },
    {
      startedAt: at(30).toISOString(),
      endedAt: at(40).toISOString(),
      isPending: true,
    },
  ]);

  // 응시자는 얼굴 장면만 따로 받는다.
  const response = await attempt.send('GET', '/face-flags');
  expect(summarize(faceFlagsSchema.parse(await response.json()))).toEqual(
    summarize(record),
  );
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

test('연습의 장면은 판단하지 않는다', async () => {
  const attempt = await createAttempt({ mode: 'practice' });
  await attempt.send('POST', '/events', createEvent(10, 15));
  const key = `window-left:${at(10).toISOString()}`;
  expect((await judge(attempt.id, key, 'ok')).status).toBe(403);
});

test('판단한 장면 중 문제 없음의 비율을 종류별로 계산한다', async () => {
  const readRates = async () => {
    const response = await fetch(`${baseUrl}/flags/false-positive-rates`);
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

/** 다른 테스트의 조각보다 먼저 꺼내지도록 올라온 시각을 앞당긴다. */
const queued = (order: number) => ({
  uploadedAt: new Date(Date.UTC(2000, 0, 1, 0, 0, order)),
});

function readQueue(ids: readonly string[]) {
  return db
    .select({
      faceCounts: proctoringSegments.faceCounts,
      failures: proctoringSegments.analysisFailures,
    })
    .from(proctoringSegments)
    .where(inArray(proctoringSegments.id, [...ids]))
    .orderBy(proctoringSegments.uploadedAt);
}

const count = async (): Promise<Analysis> => ({
  status: 'counted',
  faceCounts: [1, 0],
});

test('올라온 순서대로 꺼내고, 미룬 조각은 실패로 세지 않고, 세 번 실패한 조각은 멈춘다', async () => {
  const { id } = await createAttempt();
  const ids = [
    await addCamera(id, 0, queued(1)),
    await addCamera(id, 10, queued(2)),
    await addCamera(id, 20, queued(3)),
  ];
  const statuses = ['counted', 'failed', 'postponed'] as const;
  const taken: string[] = [];
  await takeSegments(db, 3, async (segment) => {
    taken.push(segment.id);
    const status = statuses[ids.indexOf(segment.id)];
    return status === 'counted' ? count() : { status };
  });
  expect(taken.toSorted()).toEqual(ids.toSorted());
  expect(await readQueue(ids)).toEqual([
    { faceCounts: [1, 0], failures: 0 },
    { faceCounts: null, failures: 1 },
    { faceCounts: null, failures: 0 },
  ]);

  for (const failures of [2, 3]) {
    await takeSegments(db, 1, async (segment) => {
      expect(segment.id).toBe(ids[1]);
      return { status: 'failed' };
    });
    expect((await readQueue(ids))[1].failures).toBe(failures);
  }
  await takeSegments(db, 1, async (segment) => {
    expect(segment.id).toBe(ids[2]);
    return count();
  });
});

test('분석하는 조각은 다른 작업자가 꺼내지 않고, 작업자가 죽으면 다시 꺼낸다', async () => {
  const { id } = await createAttempt();
  const segmentId = await addCamera(id, 0, queued(0));
  let crash: (error: Error) => void = () => undefined;
  const crashed = takeSegments(
    db,
    1,
    () =>
      new Promise((_, reject) => {
        crash = reject;
      }),
  );
  const isLocked = async () => {
    const { rows } = await db.execute<{ pid: number }>(sql`
      select pid from pg_locks
      where locktype = 'advisory'
        and objid::bigint = hashtext(${segmentId})::bigint & 4294967295
    `);
    return rows;
  };
  await expect.poll(isLocked).toHaveLength(1);

  // 기다리는 동안 열린 트랜잭션이 없다.
  const [{ pid }] = await isLocked();
  const { rows } = await db.execute<{ state: string }>(
    sql`select state from pg_stat_activity where pid = ${pid}`,
  );
  expect(rows).toEqual([{ state: 'idle' }]);

  const seen: string[] = [];
  await takeSegments(db, 1, async (segment) => {
    seen.push(segment.id);
    return { status: 'postponed' };
  });
  expect(seen).not.toContain(segmentId);

  // 프로세스가 죽으면 연결이 끊긴다. 그때까지의 시도는 실패로 남는다.
  await db.execute(sql`select pg_terminate_backend(${pid})`);
  await expect.poll(isLocked).toEqual([]);
  await takeSegments(db, 1, async (segment) => {
    seen.push(segment.id);
    return count();
  });
  expect(seen.at(-1)).toBe(segmentId);
  expect(await readQueue([segmentId])).toEqual([
    { faceCounts: [1, 0], failures: 1 },
  ]);
  crash(new Error('죽은 작업자'));
  await expect(crashed).rejects.toThrow('죽은 작업자');
});

test('여러 작업자가 함께 꺼내도 조각 하나를 한 번만 센다', async () => {
  const { id } = await createAttempt();
  const ids = await Promise.all(
    Array.from({ length: 12 }, (_, i) => addCamera(id, i * 10, queued(i))),
  );
  const taken: string[] = [];
  await Promise.all(
    Array.from({ length: 4 }, () =>
      takeSegments(db, 3, async (segment) => {
        taken.push(segment.id);
        await new Promise((resolve) => setTimeout(resolve, 50));
        return count();
      }),
    ),
  );
  const own = taken.filter((takenId) => ids.includes(takenId));
  expect(new Set(own).size).toBe(own.length);
  expect(own.length).toBeGreaterThan(3);
});
