import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { authoredProblems } from './authored-problems.js';
import { identityUsers } from './identity.js';

const instant = (name: string) => timestamp(name, { withTimezone: true });
const created = () => instant('created_at').defaultNow().notNull();

// 주소와 분류는 여러 판이 공유한다. 공개 전에는 currentVersionId가 없다.
export const problems = pgTable(
  'problems',
  {
    id: text().primaryKey(),
    source: text().notNull(),
    listed: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    currentVersionId: uuid('current_version_id').references(
      (): AnyPgColumn => problemVersions.id,
    ),
    createdAt: created(),
  },
  (p) => [
    index('problems_listed_position').on(p.listed, p.position),
    uniqueIndex('problems_current').on(p.currentVersionId),
    check(
      'problems_listed_version',
      sql`not ${p.listed} or ${p.currentVersionId} is not null`,
    ),
  ],
);

export const problemVersions = pgTable(
  'problem_versions',
  {
    id: uuid().primaryKey().defaultRandom(),
    problemId: text('problem_id')
      .notNull()
      .references(() => problems.id),
    number: integer().notNull(),
    manuscriptId: uuid('manuscript_id')
      .unique()
      .references(() => authoredProblems.id),
    state: text({ enum: ['PREPARING', 'FAILED', 'PUBLISHED'] }).notNull(),
    title: text().notNull(),
    client: text().notNull(),
    job: text().notNull(),
    audience: text().notNull(),
    difficulty: text({ enum: ['쉬움', '보통', '어려움'] }),
    request: text().notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    submissionLimit: integer('submission_limit').notNull().default(104857600),
    details: jsonb().$type<Record<string, unknown>>().notNull(),
    sourceUrl: text('source_url'),
    rights: text({
      enum: ['unverified', 'refused', 'storage', 'serve'],
    }).notNull(),
    rightsBasis: text('rights_basis').notNull(),
    checkedAt: instant('checked_at').notNull(),
    materialsKey: text('materials_key'),
    failure: text(),
    lease: uuid(),
    leaseUntil: instant('lease_until'),
    createdAt: created(),
    publishedAt: instant('published_at'),
  },
  (v) => [
    uniqueIndex('problem_versions_number').on(v.problemId, v.number),
    index('problem_versions_pending').on(v.state, v.leaseUntil, v.createdAt),
    check(
      'problem_versions_state',
      sql`${v.state} in ('PREPARING','FAILED','PUBLISHED') and (${v.state}='PUBLISHED')=(${v.publishedAt} is not null)`,
    ),
    check(
      'problem_versions_limits',
      sql`${v.number}>0 and ${v.durationSeconds}>0 and ${v.submissionLimit} between 1 and 1073741824`,
    ),
    check(
      'problem_versions_rights',
      sql`${v.rights} in ('unverified','refused','storage','serve')`,
    ),
    check('problem_versions_details', sql`jsonb_typeof(${v.details})='object'`),
    check(
      'problem_versions_materials',
      sql`${v.manuscriptId} is null or ${v.state}<>'PUBLISHED' or ${v.materialsKey} is not null`,
    ),
  ],
);

// 공개 조회에서는 이 표를 조인하지 않는다. 저장만 허용된 원문도 이곳에 둔다.
export const problemSecrets = pgTable('problem_version_secrets', {
  versionId: uuid('version_id')
    .primaryKey()
    .references(() => problemVersions.id),
  conditions: jsonb()
    .$type<
      readonly {
        topic: string;
        answer: string;
        /** 이 조건을 아는 담당자. 없으면 첫 담당자다. */
        person?: string;
      }[]
    >()
    .notNull()
    .default([]),
  original: text(),
});

// 기존 심사 기록과 구별해 관리자가 자료를 다시 준비하거나 공개판을 교체한 이력을 남긴다.
export const problemPublicationActions = pgTable(
  'problem_publication_actions',
  {
    id: uuid().primaryKey().defaultRandom(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => identityUsers.id),
    versionId: uuid('version_id')
      .notNull()
      .references(() => problemVersions.id),
    previousId: uuid('previous_id').references(() => problemVersions.id),
    action: text({ enum: ['retry', 'restore'] }).notNull(),
    createdAt: created(),
  },
  (t) => [
    check(
      'problem_publication_action',
      sql`(${t.action}='retry' and ${t.previousId} is null) or (${t.action}='restore' and ${t.previousId} is not null)`,
    ),
  ],
);

// 구판을 복제할 때 공개 주소를 유지하되 원래 심사 결과와 내용을 수정하지 않는다.
export const problemRevisions = pgTable(
  'problem_revisions',
  {
    draftId: uuid('draft_id')
      .primaryKey()
      .references(() => authoredProblems.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id')
      .notNull()
      .references(() => problemVersions.id),
  },
  (t) => [index('problem_revisions_parent').on(t.parentId)],
);

export const problemUploads = pgTable(
  'problem_uploads',
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => identityUsers.id),
    scope: text({ enum: ['starter', 'hidden'] }).notNull(),
    path: text().notNull(),
    size: integer().notNull(),
    sha256: text().notNull(),
    createdAt: created(),
    verifiedAt: instant('verified_at'),
  },
  (t) => [
    index('problem_uploads_owner').on(t.ownerId, t.createdAt),
    check('problem_uploads_scope', sql`${t.scope} in ('starter','hidden')`),
    check('problem_uploads_size', sql`${t.size} between 1 and 104857600`),
  ],
);

export const problemFiles = pgTable(
  'problem_files',
  {
    versionId: uuid('version_id')
      .notNull()
      .references(() => problemVersions.id),
    path: text().notNull(),
    name: text().notNull(),
    kind: text({
      enum: ['starter', 'statement', 'data', 'correct', 'wrong'],
    }).notNull(),
    size: integer().notNull(),
    sha256: text().notNull(),
    objectKey: text('object_key').notNull(),
    uploadId: uuid('upload_id').references(() => problemUploads.id),
  },
  (t) => [
    primaryKey({ columns: [t.versionId, t.path] }),
    index('problem_files_upload').on(t.uploadId),
    check(
      'problem_files_kind',
      sql`${t.kind} in ('starter','statement','data','correct','wrong')`,
    ),
    check('problem_files_size', sql`${t.size} between 0 and 104857600`),
  ],
);
