import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { expect, test } from 'vitest';
import {
  createDatabase,
  findIdentityUser,
  identitySessions,
  identityUsers,
  isAdmin,
  issueIdentitySession,
  revokeIdentitySession,
} from './index.js';

test('같은 이름과 식별자라도 제공자별로 분리하고 세션을 교체·만료·회수한다', async () => {
  const db = createDatabase(
    process.env.DATABASE_URL ??
      'postgres://postgres:postgres@127.0.0.1:5433/project_c',
  );
  const subject = randomUUID();
  const profile = { provider: 'google' as const, name: '테스터', subject };
  const expiresAt = new Date(Date.now() + 60000);
  try {
    const first = await issueIdentitySession(db, { profile, expiresAt });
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
    const second = await issueIdentitySession(db, {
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

    const other = await issueIdentitySession(db, {
      profile: { ...profile, provider: 'github' },
      expiresAt,
    });
    const otherUser = await findIdentityUser(db, other);
    expect(otherUser?.name).toBe(profile.name);
    expect(otherUser?.id).not.toBe(user?.id);
    await revokeIdentitySession(db, second);
    expect(await findIdentityUser(db, second)).toBeNull();
    expect(await findIdentityUser(db, other)).toEqual(otherUser);
    const expired = await issueIdentitySession(db, {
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
