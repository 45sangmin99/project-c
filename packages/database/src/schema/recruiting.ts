import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  boolean,
  index,
  uniqueIndex,
  integer,
  timestamp,
  check,
} from 'drizzle-orm/pg-core';
import { assessmentPlans } from './assessments.js';
import { organizations } from './organizations.js';
import { exams, examInvites } from './exams.js';
import { identityUsers } from './identity.js';

export const openings = pgTable(
  'openings',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    title: text().notNull(),
    description: text().notNull(),
    idealCandidate: text('ideal_candidate').notNull().default(''),
    ownerId: uuid('owner_id').references(() => identityUsers.id),
    reviewerId: uuid('reviewer_id').references(() => identityUsers.id),
    stages: text()
      .array()
      .notNull()
      .default(sql`ARRAY['서류','AI 평가','면접','합격','불합격']::text[]`),
    revision: integer().notNull().default(0),
    planId: uuid('plan_id')
      .unique()
      .references(() => assessmentPlans.id),
    examId: uuid('exam_id')
      .unique()
      .references(() => exams.id),
    closed: boolean().notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('openings_org_idx').on(t.organizationId)],
);

export const applications = pgTable(
  'applications',
  {
    id: uuid().primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => openings.id),
    name: text().notNull(),
    position: text().notNull().default(''),
    screeningScore: integer('screening_score'),
    email: text().notNull().default(''),
    stage: text().notNull().default('서류'),
    inviteId: uuid('invite_id')
      .unique()
      .references(() => examInvites.id),
    revision: integer().notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      'applications_screening_score',
      sql`${t.screeningScore} between 0 and 100`,
    ),
    index('applications_job_idx').on(t.jobId),
    uniqueIndex('applications_email_idx')
      .on(t.jobId, sql`lower(${t.email})`)
      .where(sql`${t.email} <> ''`),
    check(
      'applications_stage_name',
      sql`length(trim(${t.stage})) between 1 and 32`,
    ),
  ],
);
export const hiringEvents = pgTable(
  'hiring_events',
  {
    id: uuid().primaryKey().defaultRandom(),
    personId: uuid('person_id')
      .notNull()
      .references(() => applications.id),
    authorId: uuid('author_id')
      .notNull()
      .references(() => identityUsers.id),
    message: text().notNull(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('hiring_events_person_idx').on(t.personId)],
);

// 로컬 채용 시연 전용. 실제 시험 초대나 감독 세션으로 사용할 수 없다.
export const hiringTrials = pgTable('hiring_trials', {
  personId: uuid('person_id')
    .primaryKey()
    .references(() => applications.id, { onDelete: 'cascade' }),
  token: uuid().notNull().unique().defaultRandom(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  prompt: text(),
  total: integer(),
});
