import {
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { identityUsers } from './identity.js';

export const organizations = pgTable('organizations', {
  // 운영 DB로 정한 PostgreSQL 17에는 uuidv7()이 없다.
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  /** 지원자가 시험에 관해 물어볼 채용 담당자의 연락처 */
  contact: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** 기업의 시험과 지원자를 볼 수 있는 담당자. 관리자가 운영 화면이나 명령어로 넣는다. 권한은 한 종류뿐이다. */
export const memberships = pgTable(
  'memberships',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => identityUsers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId] }),
    index('memberships_user_id_index').on(table.userId),
  ],
);
