import { sql } from 'drizzle-orm';
import {
  check,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { identityUsers } from './identity.js';

export const attemptSnapshots = pgTable(
  'attempt_snapshots',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => identityUsers.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    state: text('state', {
      enum: ['paused', 'in-progress', 'submitted', 'completed'],
    }),
    value: jsonb('value').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (attempt) => [
    primaryKey({ columns: [attempt.userId, attempt.key] }),
    check(
      'attempt_snapshots_state_check',
      sql`${attempt.state} in ('paused','in-progress','submitted','completed')`,
    ),
    check(
      'attempt_snapshots_value_check',
      sql`jsonb_typeof(${attempt.value}) = 'object'`,
    ),
  ],
);
