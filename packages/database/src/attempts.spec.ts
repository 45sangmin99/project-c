import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { expect, test } from 'vitest';
import {
  completeAttempt,
  createDatabase,
  identityUsers,
  listPracticeStates,
  listSubmissionTimes,
  loadAttempt,
  saveAttempt,
} from './index.js';

test('같은 문제라도 계정별로 격리하고 현재 초안을 먼저 표시한다', async () => {
  const db = createDatabase(
    process.env.DATABASE_URL ??
      'postgres://postgres:postgres@127.0.0.1:5433/project_c',
  );
  const subject = randomUUID();
  try {
    const [first, other] = await db
      .insert(identityUsers)
      .values([
        { provider: 'google', subject, name: '테스터' },
        { provider: 'github', subject, name: '테스터' },
      ])
      .returning({ id: identityUsers.id });
    const key = 'project-c:solver:practice:abc';
    const draft = { key, userId: first.id, value: { remaining: 3 } };
    await saveAttempt(db, { ...draft, state: 'in-progress' });
    await saveAttempt(db, {
      ...draft,
      state: 'paused',
      value: { remaining: 2 },
    });
    const submission = { key: 'project-c:submission:abc', userId: first.id };
    const value = {
      submittedAt: 42,
      studio: { files: ['original'] },
      answers: null,
    };
    await saveAttempt(db, { ...submission, value, state: 'submitted' });
    expect(await listSubmissionTimes(db, first.id)).toEqual({ abc: 42 });
    expect(await listSubmissionTimes(db, other.id)).toEqual({});
    const answer = {
      ...submission,
      expectedSubmittedAt: 42,
      answers: ['답안'],
    };
    expect(await completeAttempt(db, { ...answer, userId: other.id })).toBe(
      false,
    );
    expect(
      await completeAttempt(db, { ...answer, expectedSubmittedAt: 41 }),
    ).toBe(false);
    expect(await completeAttempt(db, answer)).toBe(true);
    expect(
      await completeAttempt(db, { ...answer, answers: ['덮어쓰기'] }),
    ).toBe(false);
    expect(await loadAttempt(db, submission)).toEqual({
      ...value,
      answers: ['답안'],
    });
    expect(await loadAttempt(db, { key, userId: other.id })).toBeNull();
    expect(await listPracticeStates(db, other.id)).toEqual({});
    expect(await listPracticeStates(db, first.id)).toEqual({ abc: 'paused' });
    expect(await loadAttempt(db, { key, userId: first.id })).toEqual({
      remaining: 2,
    });
    await saveAttempt(db, { ...draft, state: null });
    expect(await listPracticeStates(db, first.id)).toEqual({
      abc: 'completed',
    });
  } finally {
    try {
      await db.delete(identityUsers).where(eq(identityUsers.subject, subject));
    } finally {
      await db.$client.end();
    }
  }
});
