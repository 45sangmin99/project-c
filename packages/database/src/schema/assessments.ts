import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { examInvites, exams } from './exams.js';
import { identityUsers } from './identity.js';
import { organizations } from './organizations.js';

// 발행할 때 기존 시험과 같은 UUID를 사용한다. 이후에는 저장된 문제와 채점표를 바꾸지 않는다.
export const assessmentPlans = pgTable(
  'assessment_plans',
  {
    id: uuid().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    examId: uuid('exam_id')
      .unique()
      .references(() => exams.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => identityUsers.id),
    revision: integer().notNull().default(1),
    definition: jsonb().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check(
      'assessment_published_id',
      sql`${table.examId} is null or ${table.id} = ${table.examId}`,
    ),
    index('assessment_plans_org_updated_idx').on(
      table.organizationId,
      table.updatedAt,
    ),
    index('assessment_plans_author_idx').on(table.authorId),
  ],
);

// 기업 초대 하나당 응시는 한 번이다. 지원자에게 결과와 검토 기록은 반환하지 않는다.
export const assessmentRuns = pgTable('assessment_runs', {
  inviteId: uuid('invite_id')
    .primaryKey()
    .references(() => examInvites.id, { onDelete: 'cascade' }),
  traces: jsonb().notNull().default([]),
  results: jsonb().notNull().default([]),
  revision: integer().notNull().default(0),
  frozenAt: timestamp('frozen_at', { withTimezone: true }),
});
export const assessmentReviews = pgTable(
  'assessment_reviews',
  {
    id: uuid().primaryKey().defaultRandom(),
    inviteId: uuid('invite_id')
      .notNull()
      .references(() => assessmentRuns.inviteId, { onDelete: 'cascade' }),
    reviewerId: uuid('reviewer_id')
      .notNull()
      .references(() => identityUsers.id),
    previousResults: jsonb('previous_results').notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('assessment_reviews_invite_idx').on(table.inviteId, table.reviewedAt),
    index('assessment_reviews_reviewer_idx').on(table.reviewerId),
  ],
);
