import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { problems } from './problems.js';

export const PROBLEM_JOBS = [
  '백엔드',
  '모바일',
  '디자인',
  'AI 설계',
  '인프라',
  '시스템 설계',
] as const;
export type ProblemJob = (typeof PROBLEM_JOBS)[number];
export const PROBLEM_DELIVERABLES = ['코드', '문서', '디자인'] as const;
export type ProblemDeliverable = (typeof PROBLEM_DELIVERABLES)[number];

/** 여러 문제가 함께 쓰는 언어와 주제. 종류마다 다른 정보가 필요해지면 표를 나눈다. */
export const tags = pgTable(
  'tags',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    kind: text({ enum: ['language', 'topic'] }).notNull(),
    name: text().notNull().unique(),
    /** 같은 뜻으로 쓰는 말. 예: 메시지 큐의 RabbitMQ, 래빗엠큐 */
    aliases: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
  },
  (t) => [check('tags_kind_check', sql`${t.kind} in ('language','topic')`)],
);

export const problemTags = pgTable(
  'problem_tags',
  {
    problemId: text('problem_id')
      .notNull()
      .references(() => problems.id, { onDelete: 'cascade' }),
    tagId: bigint('tag_id', { mode: 'number' })
      .notNull()
      .references(() => tags.id),
  },
  (t) => [
    primaryKey({ columns: [t.problemId, t.tagId] }),
    index('problem_tags_tag').on(t.tagId),
  ],
);

/** 문제마다 하나뿐인 값. 원문을 확인한 사람이 적는다. */
export const problemTraits = pgTable(
  'problem_traits',
  {
    problemId: text('problem_id')
      .primaryKey()
      .references(() => problems.id, { onDelete: 'cascade' }),
    job: text({ enum: PROBLEM_JOBS }).notNull(),
    deliverable: text({ enum: PROBLEM_DELIVERABLES }).notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      'problem_traits_job_check',
      sql`${t.job} in ('백엔드','모바일','디자인','AI 설계','인프라','시스템 설계')`,
    ),
    check(
      'problem_traits_deliverable_check',
      sql`${t.deliverable} in ('코드','문서','디자인')`,
    ),
  ],
);
