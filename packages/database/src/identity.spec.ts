import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { expect, test } from 'vitest';
import {
  createDatabase,
  findIdentityUser,
  identitySessions,
  identitySuspensions,
  identityUsers,
  isAdmin,
  issueIdentitySession,
  revokeIdentitySession,
} from './index.js';

/** 정지되지 않은 회원의 세션 */
async function signIn(
  ...args: Parameters<typeof issueIdentitySession>
): Promise<string> {
  const token = await issueIdentitySession(...args);
  if (token === null) {
    throw new Error('정지된 회원입니다.');
  }
  return token;
}

test('같은 이름과 식별자라도 제공자별로 분리하고 세션을 교체·만료·회수한다', async () => {
  const db = createDatabase(
    process.env.DATABASE_URL ??
      'postgres://postgres:postgres@127.0.0.1:5433/project_c',
  );
  const subject = randomUUID();
  const profile = { provider: 'google' as const, name: '테스터', subject };
  const expiresAt = new Date(Date.now() + 60000);
  try {
    const first = await signIn(db, { profile, expiresAt });
    const user = await findIdentityUser(db, first);
    expect(user?.name).toBe(profile.name);
    const stored = await db
      .select({ userId: identitySessions.userId })
      .from(identitySessions)
      .where(eq(identitySessions.tokenHash, first));
    expect(stored).toEqual([]);
    const userId = user?.id ?? '';
    expect(await isAdmin(db, userId)).toBe(false);
    await db
      .update(identityUsers)
      .set({ role: 'admin' })
      .where(eq(identityUsers.id, userId));
    const second = await signIn(db, {
      profile: { ...profile, name: '새 이름' },
      previousToken: first,
      expiresAt,
    });
    expect(await findIdentityUser(db, first)).toBeNull();
    expect(await findIdentityUser(db, second)).toEqual({
      id: user?.id,
      name: '새 이름',
    });

    // 다시 로그인해도 역할은 그대로다.
    expect(await isAdmin(db, userId)).toBe(true);

    const other = await signIn(db, {
      profile: { ...profile, provider: 'github' },
      expiresAt,
    });
    const otherUser = await findIdentityUser(db, other);
    expect(otherUser?.name).toBe(profile.name);
    expect(otherUser?.id).not.toBe(user?.id);
    await revokeIdentitySession(db, second);
    expect(await findIdentityUser(db, second)).toBeNull();
    expect(await findIdentityUser(db, other)).toEqual(otherUser);
    const expired = await signIn(db, {
      profile,
      expiresAt: new Date(0),
    });
    expect(await findIdentityUser(db, expired)).toBeNull();
  } finally {
    try {
      await db.delete(identityUsers).where(eq(identityUsers.subject, subject));
    } finally {
      await db.$client.end();
    }
  }
});

test('정지가 적용되면 있던 세션도 새 로그인도 막고, 풀면 다시 쓸 수 있다', async () => {
  const db = createDatabase(
    process.env.DATABASE_URL ??
      'postgres://postgres:postgres@127.0.0.1:5433/project_c',
  );
  const subject = randomUUID();
  const profile = { provider: 'google' as const, name: '테스터', subject };
  const expiresAt = new Date(Date.now() + 60000);
  try {
    const token = await signIn(db, { profile, expiresAt });
    const userId = (await findIdentityUser(db, token))?.id ?? '';
    // 응시 중에 정지하면 시험이 끝날 때까지는 그대로 쓴다.
    await db.insert(identitySuspensions).values({
      userId,
      reason: '테스트',
      effectiveAt: new Date(Date.now() + 60000),
    });
    expect(await findIdentityUser(db, token)).not.toBeNull();
    expect(await issueIdentitySession(db, { profile, expiresAt })).toBeTruthy();

    await db
      .update(identitySuspensions)
      .set({ effectiveAt: new Date(Date.now() - 1000) })
      .where(eq(identitySuspensions.userId, userId));
    expect(await findIdentityUser(db, token)).toBeNull();
    expect(await issueIdentitySession(db, { profile, expiresAt })).toBeNull();

    await db
      .delete(identitySuspensions)
      .where(eq(identitySuspensions.userId, userId));
    expect((await findIdentityUser(db, token))?.id).toBe(userId);
  } finally {
    try {
      await db.delete(identityUsers).where(eq(identityUsers.subject, subject));
    } finally {
      await db.$client.end();
    }
  }
});
