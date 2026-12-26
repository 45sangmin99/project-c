import { randomUUID } from 'node:crypto';
import {
  createDatabase,
  type Database,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import { asc, sql } from 'drizzle-orm';
import type { PgInsertValue } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import {
  type Analysis,
  type QueuedSegment,
  takeSegments,
} from './analysis-queue.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.
// 켜 둔 API 서버가 테스트의 조각을 가져가지 않도록 테이블을 따로 만들어 쓴다.

const SCHEMA = `queue_test_${randomUUID().replaceAll('-', '')}`;
const url = new URL(
  process.env.DATABASE_URL ??
    'postgres://postgres:postgres@127.0.0.1:5433/project_c',
);
url.searchParams.set('options', `-c search_path=${SCHEMA}`);

let db: Database;

beforeAll(async () => {
  db = createDatabase(url.href);
  await db.execute(sql`create schema ${sql.identifier(SCHEMA)}`);
  for (const name of ['proctoring_segments', 'proctoring_sessions']) {
    const table = sql.identifier(name);
    await db.execute(
      sql`create table ${table} (like public.${table} including all)`,
    );
  }
});

beforeEach(async () => {
  await db.execute(sql`truncate proctoring_segments`);
});

afterAll(async () => {
  await db.execute(sql`drop schema ${sql.identifier(SCHEMA)} cascade`);
  await db.$client.end();
});

/** order초에 올라온 조각을 만든다. */
async function add(
  order: number,
  changes: Partial<typeof proctoringSegments.$inferInsert> = {},
): Promise<string> {
  const id = randomUUID();
  await db.insert(proctoringSegments).values({
    id,
    sessionId: randomUUID(),
    channel: 'camera',
    mimeType: 'video/webm',
    byteSize: 1,
    startedAt: new Date(0),
    durationMs: 10_000,
    uploadedAt: new Date(order * 1000),
    ...changes,
  });
  return id;
}

/** 올라온 순서대로 돌려준다. */
function readQueue() {
  return db
    .select({
      faceCounts: proctoringSegments.faceCounts,
      failures: proctoringSegments.analysisFailures,
    })
    .from(proctoringSegments)
    .orderBy(asc(proctoringSegments.uploadedAt));
}

/** 꺼낸 조각의 ID를 돌려준다. */
async function take(limit: number, analysis: Analysis): Promise<string[]> {
  const ids: string[] = [];
  await takeSegments(db, limit, async ({ id }) => {
    ids.push(id);
    return analysis;
  });
  return ids;
}

const counted: Analysis = { status: 'counted', faceCounts: [1, 0] };
const failed: Analysis = { status: 'failed' };
const postponed: Analysis = { status: 'postponed' };

test('확인된 웹캠 조각만 올라온 순서대로 꺼내 한 번만 센다', async () => {
  const second = await add(2);
  const first = await add(1);
  const third = await add(3);
  await add(0, { channel: 'screen' });
  await add(0, { channel: 'phone' });
  await add(0, { uploadedAt: null });
  await add(0, { faceCounts: [1] });

  expect((await take(2, counted)).toSorted()).toEqual(
    [first, second].toSorted(),
  );
  expect(await take(2, counted)).toEqual([third]);
  expect(await take(2, counted)).toEqual([]);
});

test('세 번 실패한 조각은 멈추고, 미룬 조각은 실패로 세지 않는다', async () => {
  const id = await add(1);
  expect(await take(1, postponed)).toEqual([id]);
  expect(await readQueue()).toEqual([{ faceCounts: null, failures: 0 }]);

  for (const failures of [1, 2, 3]) {
    expect(await take(1, failed)).toEqual([id]);
    expect(await readQueue()).toEqual([{ faceCounts: null, failures }]);
  }
  expect(await take(1, failed)).toEqual([]);
});

test('영상을 폐기했거나 보관 기간이 지난 감독의 조각은 꺼내지 않는다', async () => {
  const addSession = async (
    changes: Partial<PgInsertValue<typeof proctoringSessions>>,
  ) => {
    const [{ id }] = await db
      .insert(proctoringSessions)
      .values({
        mode: 'practice',
        problemId: '1003',
        accessTokenHash: 'hash',
        startedAt: sql`now()`,
        expiresAt: sql`now() + interval '90 days'`,
        filesExpireAt: sql`now() + interval '14 days'`,
        ...changes,
      })
      .returning({ id: proctoringSessions.id });
    return id;
  };
  await add(1, {
    sessionId: await addSession({ filesDiscardReason: 'reviewed' }),
  });
  await add(2, {
    sessionId: await addSession({
      filesExpireAt: sql`now() - interval '1 second'`,
    }),
  });
  const kept = await add(3, { sessionId: await addSession({}) });

  expect(await take(3, counted)).toEqual([kept]);
  // 세지 못한 조각을 실패로 바꾸지 않는다.
  expect(await readQueue()).toEqual([
    { faceCounts: null, failures: 0 },
    { faceCounts: null, failures: 0 },
    { faceCounts: [1, 0], failures: 0 },
  ]);
});

test('세는 사이에 폐기한 조각은 실패로 세지 않는다', async () => {
  await add(1);
  await take(1, { status: 'discarded' });
  expect(await readQueue()).toEqual([{ faceCounts: null, failures: 0 }]);
});

test('실패한 뒤에 성공하면 앞서 실패한 횟수만 남는다', async () => {
  await add(1);
  await take(1, failed);
  await take(1, counted);
  expect(await readQueue()).toEqual([{ faceCounts: [1, 0], failures: 1 }]);
});

test('분석하는 조각은 다른 작업자가 꺼내지 않고, 작업자가 죽으면 다시 꺼낸다', async () => {
  const id = await add(1);
  let crash: (error: Error) => void = () => undefined;
  const crashed = takeSegments(
    db,
    1,
    () =>
      new Promise((_, reject) => {
        crash = reject;
      }),
  );
  const findLocks = async () => {
    const { rows } = await db.execute<{ pid: number; state: string }>(sql`
      select pid, state
      from pg_locks join pg_stat_activity using (pid)
      where locktype = 'advisory'
        and objid::bigint = hashtext(${id})::bigint & 4294967295
    `);
    return rows;
  };
  // 기다리는 동안 열린 트랜잭션이 없다. 있으면 idle in transaction이다.
  await expect.poll(findLocks).toMatchObject([{ state: 'idle' }]);
  expect(await take(1, counted)).toEqual([]);

  // 프로세스가 죽으면 연결이 끊긴다. 그때까지의 시도는 실패로 남는다.
  const [{ pid }] = await findLocks();
  await db.execute(sql`select pg_terminate_backend(${pid})`);
  await expect.poll(findLocks).toEqual([]);
  expect(await readQueue()).toEqual([{ faceCounts: null, failures: 1 }]);
  expect(await take(1, counted)).toEqual([id]);

  crash(new Error('죽은 작업자'));
  await expect(crashed).rejects.toThrow('죽은 작업자');
});

test('꺼낸 조각만 잠가 다른 작업자가 나머지를 동시에 처리한다', async () => {
  const ids = await Promise.all(
    Array.from({ length: 60 }, (_, order) => add(order)),
  );
  // 통계가 있으면 실행 계획이 달라져, 잠그는 함수가 limit보다 먼저 불릴 수 있다.
  await db.execute(sql`analyze proctoring_segments`);
  let finish = (): void => undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const taken: string[] = [];
  const work = () =>
    takeSegments(db, 1, async ({ id }) => {
      taken.push(id);
      await finished;
      return counted;
    });
  const findLockedIds = async () => {
    const { rows } = await db.execute<{ id: string }>(sql`
      select id from proctoring_segments
      where exists (
        select from pg_locks
        where locktype = 'advisory'
          and objid::bigint = hashtext(id::text)::bigint & 4294967295
      )
      order by uploaded_at
    `);
    return rows.map(({ id }) => id);
  };

  // 앞의 작업자가 끝나지 않은 채로 다음 작업자가 꺼낸다.
  const first = work();
  await expect.poll(() => taken).toEqual([ids[0]]);
  expect(await findLockedIds()).toEqual([ids[0]]);
  const second = work();
  await expect.poll(() => taken).toEqual([ids[0], ids[1]]);
  expect(await findLockedIds()).toEqual([ids[0], ids[1]]);

  finish();
  await Promise.all([first, second]);
  expect(await findLockedIds()).toEqual([]);
});

test('여러 작업자가 함께 꺼내도 조각 하나를 한 번만 센다', async () => {
  const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => add(i)));
  const taken: string[] = [];
  const analyze = async ({ id }: QueuedSegment): Promise<Analysis> => {
    taken.push(id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    return counted;
  };
  async function work(): Promise<void> {
    while (taken.length < ids.length) {
      await takeSegments(db, 2, analyze);
    }
  }
  await Promise.all([work(), work(), work(), work()]);

  expect(taken.toSorted()).toEqual(ids.toSorted());
});
