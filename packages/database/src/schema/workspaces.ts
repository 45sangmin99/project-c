import { sql } from 'drizzle-orm';
import {
  bigint,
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
import { identityUsers } from './identity.js';
import { problemVersions } from './problems.js';

const instant = (name: string) => timestamp(name, { withTimezone: true });
const member = () =>
  uuid('user_id')
    .notNull()
    .references(() => identityUsers.id, { onDelete: 'cascade' });

export const workspaceConsents = pgTable('workspace_consents', {
  userId: member().primaryKey(),
  version: text('version').notNull(),
  training: boolean('training').notNull(),
  acceptedAt: instant('accepted_at').notNull().defaultNow(),
  revokedAt: instant('revoked_at'),
  erasePending: boolean('erase_pending').notNull().default(false),
});

export const workspaceGuests = pgTable(
  'workspace_guests',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    browserHash: text('browser_hash').notNull(),
    requestKey: text('request_key').notNull(),
  },
  (g) => [
    uniqueIndex('workspace_guests_request').on(g.browserHash, g.requestKey),
  ],
);

// 발급 횟수는 체험 기록을 삭제해도 해당 시간대가 끝날 때까지 유지한다.
export const workspaceTrialLimits = pgTable(
  'workspace_trial_limits',
  {
    bucket: text().primaryKey(),
    issued: integer().notNull(),
    expiresAt: instant('expires_at').notNull(),
  },
  (l) => [index('workspace_trial_limits_expiry').on(l.expiresAt)],
);

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => identityUsers.id, {
      onDelete: 'cascade',
    }),
    guestId: uuid('guest_id').references(() => workspaceGuests.id, {
      onDelete: 'cascade',
    }),
    lastActivityAt: instant('last_activity_at'),
    trialExpiresAt: instant('trial_expires_at'),
    trialRevokedAt: instant('trial_revoked_at'),
    trialReviewedAt: instant('trial_reviewed_at'),
    retentionHours: integer('retention_hours').notNull().default(24),
    analysisRemaining: integer('analysis_remaining').notNull().default(0),
    analysisInput: jsonb('analysis_input'),
    analysisLeaseUntil: instant('analysis_lease_until'),
    analysisError: text('analysis_error'),
    problemId: text('problem_id').notNull(),
    queueOrder: bigint('queue_order', {
      mode: 'bigint',
    }).generatedAlwaysAsIdentity(),
    systemCheckedAt: instant('system_checked_at'),
    runtimeId: text('runtime_id'),
    reviewSeenAt: instant('review_seen_at'),
    runtime: text('runtime', { enum: ['ecs', 'kubernetes'] })
      .notNull()
      .default('ecs'),
    // 과거 응시는 시간과 자료가 일치할 때만 이관한다.
    problemVersionId: uuid('problem_version_id').references(
      () => problemVersions.id,
    ),
    state: text('state', {
      enum: [
        'QUEUED',
        'PREPARING',
        'READY',
        'RUNNING',
        'SAVING',
        'AWAY',
        'RECOVERING',
        'SUBMITTING',
        'SUBMITTED',
        'ABANDONED',
        'INVALIDATED',
        'INCOMPLETE',
      ],
    }).notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
    endedAt: instant('ended_at'),
    consentVersion: text('consent_version').notNull(),
    consentAt: instant('consent_at').notNull(),
    training: boolean('training').notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    submissionLimit: integer('submission_limit').notNull(),
    materialsKey: text('materials_key').notNull(),
    generation: integer('generation').notNull().default(1),
    taskId: text('task_id'),
    loginReady: boolean('login_ready').notNull().default(false),
    prepareUntil: instant('prepare_until'),
    extended: boolean('extended').notNull().default(false),
    provider: text('provider'),
    model: text('model'),
    startedAt: instant('started_at'),
    deadlineAt: instant('deadline_at'),
    disconnectedAt: instant('disconnected_at'),
    pausedAt: instant('paused_at'),
    faultAt: instant('fault_at'),
    recoveries: integer('recoveries').notNull().default(0),
    backupErrorAt: instant('backup_error_at'),
    heartbeatAt: instant('heartbeat_at'),
    lastCheckpoint: text('last_checkpoint'),
    previousCheckpoint: text('previous_checkpoint'),
    lastValid: text('last_valid'),
    lastValidAt: instant('last_valid_at'),
    submissionId: uuid('submission_id').unique(),
    submittingAt: instant('submitting_at'),
    submissionRef: text('submission_ref'),
    fallbackAt: instant('fallback_at'),
    logsIncomplete: boolean('logs_incomplete').notNull().default(false),
    lastSequence: integer('last_sequence').notNull().default(0),
    lastBatch: integer('last_batch').notNull().default(0),
    notice: text('notice'),
    // 짧은 작업 임대. AWS 호출 동안 DB 트랜잭션을 열어 두지 않는다.
    lease: uuid('lease'),
    leaseUntil: instant('lease_until'),
    wakeAt: instant('wake_at').defaultNow(),
    cleanedAt: instant('cleaned_at'),
  },
  (w) => [
    check('workspaces_owner', sql`num_nonnulls(${w.userId}, ${w.guestId}) = 1`),
    check(
      'workspaces_trial_restrictions',
      sql`${w.guestId} is null or (not ${w.training} and ${w.retentionHours}>0 and ${w.analysisRemaining}>=0)`,
    ),
    uniqueIndex('workspaces_guest')
      .on(w.guestId)
      .where(sql`${w.guestId} is not null`),
    index('workspaces_guest_due')
      .on(w.trialExpiresAt)
      .where(sql`${w.guestId} is not null`),
    index('workspaces_guest_analysis')
      .on(w.analysisLeaseUntil)
      .where(
        sql`${w.guestId} is not null and ${w.analysisInput} is not null and ${w.analysisError} is null`,
      ),
    uniqueIndex('workspaces_active_member')
      .on(w.userId)
      .where(sql`${w.endedAt} is null`),
    index('workspaces_queue')
      .on(w.queueOrder)
      .where(sql`${w.state}='QUEUED'`),
    check(
      'workspaces_runtime_check',
      sql`${w.runtime} in ('ecs','kubernetes')`,
    ),
    index('workspaces_review_due')
      .on(w.reviewSeenAt)
      .where(sql`${w.reviewSeenAt} is not null`),
    index('workspaces_history').on(w.userId, w.problemId, w.createdAt),
    index('workspaces_version').on(w.problemVersionId),
    index('workspaces_due')
      .on(w.wakeAt)
      .where(sql`${w.cleanedAt} is null`),
    check(
      'workspaces_state_check',
      sql`${w.state} in ('QUEUED','PREPARING','READY','RUNNING','SAVING','AWAY','RECOVERING','SUBMITTING','SUBMITTED','ABANDONED','INVALIDATED','INCOMPLETE')`,
    ),
    check(
      'workspaces_end_check',
      sql`(${w.endedAt} is not null) = (${w.state} in ('SUBMITTED','ABANDONED','INVALIDATED','INCOMPLETE'))`,
    ),
    check(
      'workspaces_limit_check',
      sql`${w.durationSeconds}>0 and ${w.submissionLimit} between 1 and 1073741824`,
    ),
  ],
);

// 리뷰를 작성한 날의 최신판이 아니라 실제 응시에 고정된 버전으로 집계한다.
export const problemRatings = pgTable(
  'problem_ratings',
  {
    attemptId: uuid('attempt_id')
      .primaryKey()
      .references(() => workspaces.id),
    stars: integer().notNull(),
    review: text().notNull(),
    createdAt: instant('created_at').defaultNow().notNull(),
  },
  (t) => [check('problem_ratings_stars', sql`${t.stars} between 1 and 5`)],
);

const attempt = () =>
  uuid('attempt_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' });

// 실행 조건을 먼저 영속화한다. 응답 유실 후에도 clientToken과 모든 조건이 같다.
export const workspaceTasks = pgTable(
  'workspace_tasks',
  {
    attemptId: attempt(),
    generation: integer('generation').notNull(),
    launchId: uuid('launch_id').notNull().unique().defaultRandom(),
    // 기존 ECS 기록은 유지하고 신규 배정은 실행 명세와 Pod UID를 저장한다.
    cluster: text('cluster'),
    definition: text('definition'),
    subnet: text('subnet'),
    securityGroup: text('security_group'),
    podSpec: jsonb('pod_spec').$type<Record<string, unknown>>(),
    internalIp: text('internal_ip'),
    ready: boolean('ready').notNull().default(false),
    stage: text('stage', { enum: ['placing', 'downloading', 'connecting'] }),
    taskId: text('task_id').unique(),
    createdAt: instant('created_at').notNull().defaultNow(),
    requestedAt: instant('requested_at'),
    closedAt: instant('closed_at'),
  },
  (t) => [
    primaryKey({ columns: [t.attemptId, t.generation] }),
    check(
      'workspace_tasks_route_check',
      sql`not ${t.ready} or (${t.internalIp} is not null and ${t.taskId} is not null and ${t.closedAt} is null)`,
    ),
    check(
      'workspace_tasks_stage_check',
      sql`${t.stage} in ('placing','downloading','connecting')`,
    ),
    check(
      'workspace_tasks_engine_check',
      sql`${t.podSpec} is not null or (${t.cluster} is not null and ${t.definition} is not null and ${t.subnet} is not null and ${t.securityGroup} is not null)`,
    ),
  ],
);

export const workspaceTickets = pgTable(
  'workspace_tickets',
  {
    hash: text('hash').primaryKey(),
    attemptId: attempt(),
    generation: integer('generation').notNull(),
    expiresAt: instant('expires_at').notNull(),
  },
  (t) => [
    index('workspace_ticket_expiry').on(t.expiresAt),
    index('workspace_ticket_attempt').on(t.attemptId),
  ],
);

export const workspaceRequests = pgTable(
  'workspace_requests',
  {
    userId: member(),
    key: text('key').notNull(),
    digest: text('digest').notNull(),
    attemptId: attempt(),
    result: jsonb('result')
      .$type<{ attemptId: string; state: string; submissionId?: string }>()
      .notNull(),
  },
  (r) => [
    primaryKey({ columns: [r.userId, r.key] }),
    index('workspace_request_attempt').on(r.attemptId),
  ],
);

export const workspaceBatches = pgTable(
  'workspace_batches',
  {
    attemptId: attempt(),
    batchNumber: integer('batch_number').notNull(),
    digest: text('digest').notNull(),
    objectKey: text('object_key').notNull(),
    firstSequence: integer('first_sequence').notNull(),
    lastSequence: integer('last_sequence').notNull(),
    acceptedThrough: integer('accepted_through').notNull(),
    missing: jsonb('missing').$type<[number, number][]>().notNull(),
    receivedAt: instant('received_at').notNull().defaultNow(),
  },
  (b) => [
    primaryKey({ columns: [b.attemptId, b.batchNumber] }),
    uniqueIndex('workspace_event_start').on(b.attemptId, b.firstSequence),
    check(
      'workspace_event_range',
      sql`${b.firstSequence}>0 and ${b.lastSequence}>=${b.firstSequence} and ${b.batchNumber}>0`,
    ),
  ],
);

export const writtenReviews = pgTable('workspace_written_reviews', {
  attemptId: uuid('attempt_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  answer: text().notNull(),
  file: text().notNull(),
  report: jsonb().notNull(),
});

/** 연습 코치가 평가를 보고 정한 목표. 회원마다 끝나지 않은 목표는 하나다. */
export const practiceGoals = pgTable(
  'practice_goals',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: member(),
    axis: text({ enum: ['기술', '의도', '인지'] }).notNull(),
    goal: text().notNull(),
    // 파일로 된 문제는 problems에 없어 외래 키를 걸 수 없다.
    problemId: text('problem_id').notNull(),
    /** 목표를 정할 때 본 마지막 평가 */
    basedOn: uuid('based_on')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    startScore: integer('start_score').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
    /** 목표를 이뤘는지 마지막으로 확인한 평가 */
    checkedOn: uuid('checked_on').references(() => workspaces.id, {
      onDelete: 'cascade',
    }),
    checks: integer().notNull().default(0),
    endScore: integer('end_score'),
    /** 이뤘는지 볼 때 근거로 삼은 평가 문장 */
    evidence: text(),
    isAchieved: boolean('is_achieved'),
    closedAt: instant('closed_at'),
  },
  (g) => [
    uniqueIndex('practice_goals_open_member')
      .on(g.userId)
      .where(sql`${g.closedAt} is null`),
    index('practice_goals_history').on(g.userId, g.createdAt),
    check(
      'practice_goals_axis_check',
      sql`${g.axis} in ('기술','의도','인지')`,
    ),
    check(
      'practice_goals_close_check',
      sql`(${g.closedAt} is null) = (${g.isAchieved} is null)`,
    ),
    check(
      'practice_goals_score_check',
      sql`${g.startScore} between 0 and 100 and (${g.endScore} is null or ${g.endScore} between 0 and 100)`,
    ),
  ],
);

// 회수 절차와 응시 등록이 같은 DB 잠금 안에서 새 입장 차단 여부를 확인한다.
export const workspaceRuntimeControls = pgTable('workspace_runtime_controls', {
  runtimeId: text('runtime_id').primaryKey(),
  drainOwner: text('drain_owner'),
  changedAt: instant('changed_at').notNull().defaultNow(),
});
