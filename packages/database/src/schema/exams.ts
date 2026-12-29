import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { identityUsers } from './identity.js';
import { organizations } from './organizations.js';

export const exams = pgTable(
  'exams',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    name: text().notNull(),
    problemId: text('problem_id').notNull(),
    problemTitle: text('problem_title').notNull(),
    timeLimitMinutes: integer('time_limit_minutes').notNull(),
    /** 화면, 웹캠, 휴대폰 카메라를 녹화하는 시험인지 */
    isProctored: boolean('is_proctored').notNull(),
    /** 시작할 수 있는 첫날과 마지막 날. 한국 날짜다. */
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    /** 역량별 평가 비중. 합은 100이다. */
    weights: jsonb().$type<Readonly<Record<string, number>>>().notNull(),
    /** 응시 기록의 보관 기간. 감독 영상과 사진은 더 일찍 폐기한다. */
    retentionDays: integer('retention_days').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('exams_period_check', sql`${table.startsOn} <= ${table.endsOn}`),
    check('exams_time_limit_check', sql`${table.timeLimitMinutes} > 0`),
    check('exams_retention_days_check', sql`${table.retentionDays} > 0`),
    index('exams_organization_id_index').on(table.organizationId),
  ],
);

/** 지원자 한 명에게 보낸 응시 링크 */
export const examInvites = pgTable(
  'exam_invites',
  {
    id: uuid().primaryKey().defaultRandom(),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id),
    /** 링크에 들어가는 값. 감독 세션도 이 값으로 초대를 가리킨다. */
    token: text().notNull().unique(),
    applicantName: text('applicant_name').notNull(),
    /** 이 초대로 응시할 계정. 처음 응시 준비에 들어간 계정이 되고, 그 뒤에는 바뀌지 않는다. */
    userId: uuid('user_id').references(() => identityUsers.id),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    state: text({ enum: ['not-started', 'in-progress', 'completed'] })
      .notNull()
      .default('not-started'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /** 지원자가 동의를 철회한 시각. 기록을 지우고 다시 응시할 수 없다. 철회한 사실만 남긴다. */
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'exam_invites_claimed_check',
      sql`(${table.userId} is null) = (${table.claimedAt} is null)`,
    ),
    check(
      'exam_invites_withdrawn_check',
      sql`${table.withdrawnAt} is null or ${table.userId} is not null`,
    ),
    check(
      'exam_invites_state_check',
      sql`(${table.state} = 'not-started' and ${table.startedAt} is null and ${table.finishedAt} is null) or (${table.state} = 'in-progress' and ${table.startedAt} is not null and ${table.finishedAt} is null) or (${table.state} = 'completed' and ${table.startedAt} is not null and ${table.finishedAt} is not null)`,
    ),
    index('exam_invites_exam_id_index').on(table.examId),
    index('exam_invites_user_id_index').on(table.userId),
  ],
);

/** 지원자가 응시하기 전에 동의한 항목. 안내 문구가 바뀌면 noticeVersion도 바뀌고, 다시 동의하면 새 행이 된다. */
export const examConsents = pgTable(
  'exam_consents',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    inviteId: uuid('invite_id')
      .notNull()
      .references(() => examInvites.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => identityUsers.id),
    kind: text({
      enum: ['records', 'recording', 'photos', 'face-match', 'desk'],
    }).notNull(),
    noticeVersion: text('notice_version').notNull(),
    agreedAt: timestamp('agreed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'exam_consents_kind_check',
      sql`${table.kind} in ('records', 'recording', 'photos', 'face-match', 'desk')`,
    ),
    unique('exam_consents_once_unique').on(
      table.inviteId,
      table.kind,
      table.noticeVersion,
    ),
    index('exam_consents_user_id_index').on(table.userId),
  ],
);

// 표준 시험의 채점 근거. 응시 링크 조회와 분리해 기업 담당자에게만 반환한다.
export const examReports = pgTable('exam_reports', {
  inviteId: uuid('invite_id')
    .primaryKey()
    .references(() => examInvites.id, { onDelete: 'cascade' }),
  evidence: jsonb().notNull(),
});
