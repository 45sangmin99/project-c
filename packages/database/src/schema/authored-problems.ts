import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { identityUsers } from './identity.js';

/** 운영자가 항목마다 고쳐 달라고 적은 것. 형식은 contracts의 reviewNoteSchema와 같다. */
interface ReviewNote {
  readonly place: string;
  readonly label: string;
  /** 돌려보낼 때 그 항목에 적혀 있던 내용 */
  readonly text: string;
  readonly ask: string;
}

/**
 * 회원이 출제한 원고. 승인과 별도로 자료 검증을 마친 판만 목록에 나타난다.
 * draft와 returned만 고칠 수 있고, waiting과 approved는 잠근다.
 */
export const authoredProblems = pgTable(
  'authored_problems',
  {
    // 운영 DB로 정한 PostgreSQL 17에는 uuidv7()이 없다.
    id: uuid().primaryKey().defaultRandom(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => identityUsers.id),
    state: text({ enum: ['draft', 'waiting', 'returned', 'approved'] })
      .notNull()
      .default('draft'),
    /** 숨긴 조건도 들어 있어 출제자와 관리자에게만 보낸다. 형식은 contracts의 problemContentSchema와 같다. */
    content: jsonb().$type<Record<string, unknown>>().notNull(),
    /** 마지막으로 돌려보낼 때 적은 것. 돌려보낸 적이 없으면 빈 배열이다. */
    notes: jsonb().$type<readonly ReviewNote[]>().notNull().default([]),
    /** 마지막으로 공개를 신청한 시각 */
    requestedAt: timestamp('requested_at', { withTimezone: true }),
    /** 마지막으로 승인하거나 돌려보낸 시각 */
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** 출제자가 내용을 마지막으로 저장한 시각 */
    savedAt: timestamp('saved_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'authored_problems_state_check',
      sql`(${table.state} = 'draft' and ${table.requestedAt} is null and ${table.decidedAt} is null) or (${table.state} = 'waiting' and ${table.requestedAt} is not null) or (${table.state} in ('returned', 'approved') and ${table.requestedAt} is not null and ${table.decidedAt} is not null)`,
    ),
    check(
      'authored_problems_content_check',
      sql`jsonb_typeof(${table.content}) = 'object'`,
    ),
    index('authored_problems_author_id_index').on(table.authorId),
    index('authored_problems_state_requested_at_index').on(
      table.state,
      table.requestedAt,
    ),
  ],
);
