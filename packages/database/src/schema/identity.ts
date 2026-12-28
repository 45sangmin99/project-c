import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

// RDS PostgreSQL 17에서는 uuidv7()을 지원하지 않는다.
export const identityUsers = pgTable(
  'identity_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider', { enum: ['google', 'github'] }).notNull(),
    subject: text('subject').notNull(),
    name: text('name').notNull(),
    /**
     * 서비스 전체의 권한. 운영자가 명령어로만 바꾼다.
     * 기업의 담당자인지는 memberships에 있다. 한 사람이 어느 기업의 담당자이면서 다른 기업의 지원자일 수 있다.
     */
    role: text('role', { enum: ['user', 'admin'] })
      .notNull()
      .default('user'),
    /** 처음 로그인한 시각. 이 컬럼이 생기기 전에 가입했으면 알 수 없어 null이다. */
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (user) => [
    unique().on(user.provider, user.subject),
    check(
      'identity_users_provider_check',
      sql`${user.provider} in ('google', 'github')`,
    ),
    check('identity_users_role_check', sql`${user.role} in ('user', 'admin')`),
  ],
);

export const identitySessions = pgTable(
  'identity_sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => identityUsers.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (session) => [
    index('identity_sessions_user_idx').on(session.userId),
    index('identity_sessions_expiry_idx').on(session.expiresAt),
  ],
);
