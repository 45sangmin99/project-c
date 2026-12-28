import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { identityUsers } from './identity.js';

/** 서비스 관리자가 바꾼 것. API의 DB 계정은 더하기만 할 수 있고 읽거나 고칠 수 없다. */
export const adminLogs = pgTable(
  'admin_logs',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => identityUsers.id),
    action: text({
      enum: [
        'reviewer-added',
        'reviewer-removed',
        'organization-created',
        'organization-updated',
        'problem-approved',
        'problem-returned',
        'member-suspended',
        'member-restored',
      ],
    }).notNull(),
    /** 바꾼 기업, 문제, 회원. 문제는 지울 수 있고, 지워도 기록은 남겨야 하므로 외래 키를 걸지 않는다. */
    targetId: uuid('target_id').notNull(),
    /** 담당자를 넣거나 뺐을 때의 회원 */
    userId: uuid('user_id'),
    /** 기업의 이름과 연락처나 돌려보낸 이유처럼, 나중에 바뀔 수 있는 값 */
    detail: jsonb().$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'admin_logs_action_check',
      sql`${table.action} in ('reviewer-added', 'reviewer-removed', 'organization-created', 'organization-updated', 'problem-approved', 'problem-returned', 'member-suspended', 'member-restored')`,
    ),
    check(
      'admin_logs_user_id_check',
      sql`(${table.action} in ('reviewer-added', 'reviewer-removed')) = (${table.userId} is not null)`,
    ),
  ],
);
