import { sql } from 'drizzle-orm';
import {
  pgTable,
  jsonb,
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
    department: text().notNull().default(''),
    experience: text().notNull().default(''),
    employment: text().notNull().default(''),
    intake: text({ enum: ['접수 예정', '접수 중', '접수 마감'] }),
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
  (t) => [
    index('openings_org_idx').on(t.organizationId),
    check(
      'openings_intake',
      sql`${t.intake} in ('접수 예정','접수 중','접수 마감')`,
    ),
  ],
);

export const applications = pgTable(
  'applications',
  {
    id: uuid().primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => openings.id),
    name: text().notNull(),
    applicationText: text('application_text'),
    profile: jsonb(),
    memo: text().notNull().default(''),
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

// 공고별로 확정한 평가 내용은 이후 JD 수정과 독립적으로 보존한다.
export const hiringRounds = pgTable(
  'hiring_rounds',
  {
    id: uuid().primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => openings.id),
    title: text().notNull(),
    definition: jsonb(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('hiring_rounds_job_idx').on(t.jobId)],
);
export const hiringEntries = pgTable(
  'hiring_entries',
  {
    personId: uuid('person_id')
      .primaryKey()
      .references(() => applications.id),
    roundId: uuid('round_id')
      .notNull()
      .references(() => hiringRounds.id),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    state: text({ enum: ['미응시', '응시 중', '제출 완료', '채점 완료'] })
      .notNull()
      .default('미응시'),
    report: jsonb(),
  },
  (t) => [
    index('hiring_entries_round_idx').on(t.roundId),
    check('entry_period', sql`${t.startsAt}<${t.endsAt}`),
    check(
      'entry_report',
      sql`(${t.state}='채점 완료') = (${t.report} is not null)`,
    ),
  ],
);
