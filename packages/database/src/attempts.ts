import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Database } from './client.js';
import type { SqliteDatabase } from './sqlite.js';
import { attemptSnapshots } from './schema/index.js';

export type AttemptSnapshot = Pick<
  typeof attemptSnapshots.$inferSelect,
  'userId' | 'key' | 'value' | 'state'
>;
export type PracticeState = NonNullable<AttemptSnapshot['state']>;

export async function saveAttempt(
  db: Database | SqliteDatabase,
  { userId, key, value, state }: AttemptSnapshot,
): Promise<void> {
  if ('sqlite' in db) {
    return db.save({ userId, key, value, state });
  }
  await db
    .insert(attemptSnapshots)
    .values({ userId, key, value, state })
    .onConflictDoUpdate({
      target: [attemptSnapshots.userId, attemptSnapshots.key],
      set: { value, state },
    });
}

export async function loadAttempt(
  db: Database | SqliteDatabase,
  { userId, key }: Pick<AttemptSnapshot, 'userId' | 'key'>,
): Promise<Record<string, unknown> | null> {
  if ('sqlite' in db) {
    return db.load({ userId, key });
  }
  const [row] = await db
    .select({ value: attemptSnapshots.value })
    .from(attemptSnapshots)
    .where(
      and(eq(attemptSnapshots.userId, userId), eq(attemptSnapshots.key, key)),
    )
    .limit(1);
  return row?.value ?? null;
}

export async function listPracticeStates(
  db: Database | SqliteDatabase,
  userId: string,
): Promise<Record<string, PracticeState>> {
  // 본문을 읽지 않는다. 이전 제출 후 다시 풀기 시작했으면 현재 초안이 우선한다.
  const rows =
    'sqlite' in db
      ? db.states(userId)
      : await db
          .select({ key: attemptSnapshots.key, state: attemptSnapshots.state })
          .from(attemptSnapshots)
          .where(
            and(
              eq(attemptSnapshots.userId, userId),
              isNotNull(attemptSnapshots.state),
            ),
          )
          .orderBy(asc(attemptSnapshots.key));
  const states = new Map<string, PracticeState>();
  for (const { key, state } of rows) {
    const id = key.slice(key.lastIndexOf(':') + 1);
    if (
      state &&
      (key.startsWith('project-c:solver:practice:') || !states.has(id))
    ) {
      states.set(id, state);
    }
  }
  return Object.fromEntries(states);
}

// 먼저 답한 탭 또는 새 풀이가 있으면 기존 제출을 그대로 보존한다.
export async function completeAttempt(
  db: Database | SqliteDatabase,
  {
    userId,
    key,
    answers,
    expectedSubmittedAt,
  }: {
    userId: string;
    key: string;
    answers: readonly string[];
    expectedSubmittedAt: number;
  },
): Promise<boolean> {
  if ('sqlite' in db) {
    return db.complete({ userId, key, answers, expectedSubmittedAt });
  }
  const updated = await db
    .update(attemptSnapshots)
    .set({
      state: 'completed',
      value: sql`jsonb_set(${attemptSnapshots.value}, '{answers}', ${JSON.stringify(answers)}::jsonb)`,
    })
    .where(
      and(
        eq(attemptSnapshots.userId, userId),
        eq(attemptSnapshots.key, key),
        eq(attemptSnapshots.state, 'submitted'),
        sql`${attemptSnapshots.value}->'submittedAt' = ${JSON.stringify(expectedSubmittedAt)}::jsonb`,
      ),
    )
    .returning({ key: attemptSnapshots.key });
  return updated.length === 1;
}

// 현재 저장된 제출 시각만 조회한다. 답안과 초안 본문은 가져오지 않는다.
export async function listSubmissionTimes(
  db: Database | SqliteDatabase,
  userId: string,
) {
  const rows =
    'sqlite' in db
      ? db.submissionTimes(userId)
      : await db
          .select({
            key: attemptSnapshots.key,
            stamp: sql<unknown>`${attemptSnapshots.value}->'submittedAt'`,
          })
          .from(attemptSnapshots)
          .where(
            and(
              eq(attemptSnapshots.userId, userId),
              sql`${attemptSnapshots.state} in ('completed','submitted')`,
            ),
          );
  const prefix = 'project-c:submission:';
  const times = new Map<string, number>();
  for (const { key, stamp } of rows) {
    if (
      typeof key === 'string' &&
      key.startsWith(prefix) &&
      typeof stamp === 'number' &&
      Number.isFinite(new Date(stamp).getTime())
    )
      times.set(key.slice(prefix.length), stamp);
  }
  return Object.fromEntries(times);
}
