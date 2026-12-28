import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lte, or, sql } from 'drizzle-orm';
import type { Database } from './client.js';
import type { SqliteDatabase } from './sqlite.js';
import { identitySessions, identityUsers } from './schema/index.js';

export type IdentityProfile = Pick<
  typeof identityUsers.$inferInsert,
  'provider' | 'subject' | 'name'
>;
export type IdentityUser = Pick<
  typeof identityUsers.$inferSelect,
  'id' | 'name'
>;

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueIdentitySession(
  db: Database | SqliteDatabase,
  {
    profile,
    previousToken,
    expiresAt,
  }: {
    profile: IdentityProfile;
    previousToken?: string;
    expiresAt: Date;
  },
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  if ('sqlite' in db) {
    db.issue({
      profile,
      tokenHash: hashToken(token),
      previousHash: previousToken ? hashToken(previousToken) : null,
      expiresAt,
    });
    return token;
  }
  await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(identityUsers)
      .values({
        provider: profile.provider,
        subject: profile.subject,
        name: profile.name,
      })
      .onConflictDoUpdate({
        target: [identityUsers.provider, identityUsers.subject],
        set: { name: profile.name },
      })
      .returning({ id: identityUsers.id });

    await tx
      .delete(identitySessions)
      .where(
        or(
          lte(identitySessions.expiresAt, sql`now()`),
          previousToken
            ? eq(identitySessions.tokenHash, hashToken(previousToken))
            : undefined,
        ),
      );
    await tx
      .insert(identitySessions)
      .values({ userId: user.id, tokenHash: hashToken(token), expiresAt });
  });
  return token;
}

export async function findIdentityUser(
  db: Database | SqliteDatabase,
  token: string,
): Promise<IdentityUser | null> {
  if ('sqlite' in db) {
    return db.findUser(hashToken(token));
  }
  const [user] = await db
    .select({ id: identityUsers.id, name: identityUsers.name })
    .from(identitySessions)
    .innerJoin(identityUsers, eq(identityUsers.id, identitySessions.userId))
    .where(
      and(
        eq(identitySessions.tokenHash, hashToken(token)),
        gt(identitySessions.expiresAt, sql`now()`),
      ),
    )
    .limit(1);
  return user ?? null;
}

export async function revokeIdentitySession(
  db: Database | SqliteDatabase,
  token: string,
): Promise<void> {
  if ('sqlite' in db) {
    return db.revoke(hashToken(token));
  }
  await db
    .delete(identitySessions)
    .where(eq(identitySessions.tokenHash, hashToken(token)));
}
