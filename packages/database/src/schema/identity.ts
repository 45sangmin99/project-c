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
  },
  (user) => [
    unique().on(user.provider, user.subject),
    check(
      'identity_users_provider_check',
      sql`${user.provider} in ('google', 'github')`,
    ),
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
