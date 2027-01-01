import { createHash, randomBytes } from 'node:crypto';
import { and, eq, exists, gt, lte, not, or, sql } from 'drizzle-orm';
import type { Database } from './client.js';
import type { SqliteDatabase } from './sqlite.js';
import {
  identitySessions,
  identitySuspensions,
  identityUsers,
} from './schema/index.js';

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

/** 공용 데이터에서는 일반 회원이고 예시 데이터에서만 관리자다. */
export const TEST_ADMIN_ID = '00000000-0000-4000-8000-00000000da01';
export const TEST_ADMIN_PROFILE = {
  provider: 'github',
  subject: 'dev:test-admin',
  name: '테스트 관리자',
} as const;

/** 전용 뷰가 실제 회원의 권한과 테스트 관리자 권한, 기업 소속을 함께 확인한다. */
export async function hasTestAdmin(
  db: Database | SqliteDatabase,
): Promise<boolean> {
  if ('sqlite' in db) return false;
  const result = await db.execute(sql`
    select 1 from sphinx_demo_admin.enabled where id = ${TEST_ADMIN_ID}
  `);
  return result.rows.length === 1;
}

/** 정지된 회원이면 세션을 만들지 않고 null을 돌려준다. */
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
): Promise<string | null> {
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
  const isIssued = await db.transaction(async (tx) => {
    // Drizzle의 insert는 적지 않은 컬럼까지 모두 나열한다. 웹의 DB 계정에는 role을 쓸 권한이 없어 직접 적는다.
    const {
      rows: [user],
    } = await tx.execute<{ id: string }>(sql`
      insert into ${identityUsers} (provider, subject, name)
      values (${profile.provider}, ${profile.subject}, ${profile.name})
      on conflict (provider, subject) do update set name = excluded.name
      returning id`);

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
    const [suspension] = await tx
      .select({ userId: identitySuspensions.userId })
      .from(identitySuspensions)
      .where(
        and(
          eq(identitySuspensions.userId, user.id),
          lte(identitySuspensions.effectiveAt, sql`now()`),
        ),
      );
    if (suspension) {
      return false;
    }
    await tx
      .insert(identitySessions)
      .values({ userId: user.id, tokenHash: hashToken(token), expiresAt });
    return true;
  });
  return isIssued ? token : null;
}

/** 정지된 회원의 세션은 없는 것으로 본다. 정지를 풀면 다시 쓸 수 있다. */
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
        not(
          exists(
            db
              .select({ userId: identitySuspensions.userId })
              .from(identitySuspensions)
              .where(
                and(
                  eq(identitySuspensions.userId, identityUsers.id),
                  lte(identitySuspensions.effectiveAt, sql`now()`),
                ),
              ),
          ),
        ),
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

/** 관리자는 PostgreSQL에만 있다. 관리자에서 빼면 다음에 물을 때부터 false다. */
export async function isAdmin(
  db: Database | SqliteDatabase,
  userId: string,
): Promise<boolean> {
  if ('sqlite' in db || userId === TEST_ADMIN_ID) {
    return false;
  }
  const [admin] = await db
    .select({ id: identityUsers.id })
    .from(identityUsers)
    .where(and(eq(identityUsers.id, userId), eq(identityUsers.role, 'admin')));
  return admin !== undefined;
}
