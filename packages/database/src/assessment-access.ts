import { getTableName, sql, type SQL } from 'drizzle-orm';
import type { Database } from './client.js';
import {
  applications,
  writtenReviews,
  assessmentPlans,
  assessmentReviews,
  assessmentRuns,
  attemptSnapshots,
  examConsents,
  examInvites,
  exams,
  hiringEvents,
  hiringEntries,
  hiringRounds,
  examReports,
  memberships,
  openings,
  organizations,
  practiceGoals,
  problemTags,
  problemTraits,
  proctoringAccessLogs,
  tags,
} from './schema/index.js';

// 마이그레이션과 API 준비 검사가 같은 권한 목록을 쓴다. 수정은 실제로 쓰는 컬럼에만 허용한다.
const ACCESS = [
  { table: writtenReviews, actions: ['SELECT', 'INSERT'], updates: [] },
  { table: tags, actions: ['SELECT'], updates: [] },
  { table: problemTags, actions: ['SELECT'], updates: [] },
  { table: problemTraits, actions: ['SELECT'], updates: [] },
  {
    table: practiceGoals,
    actions: ['SELECT', 'INSERT'],
    updates: [
      practiceGoals.checkedOn,
      practiceGoals.checks,
      practiceGoals.endScore,
      practiceGoals.evidence,
      practiceGoals.isAchieved,
      practiceGoals.closedAt,
    ],
  },
  {
    table: openings,
    actions: ['SELECT', 'INSERT'],
    updates: [
      openings.title,
      openings.department,
      openings.experience,
      openings.employment,
      openings.intake,
      openings.description,
      openings.idealCandidate,
      openings.ownerId,
      openings.reviewerId,
      openings.stages,
      openings.planId,
      openings.examId,
      openings.closed,
      openings.revision,
    ],
  },
  {
    table: applications,
    actions: ['SELECT', 'INSERT', 'DELETE'],
    updates: [
      applications.memo,
      applications.stage,
      applications.inviteId,
      applications.revision,
    ],
  },
  { table: examReports, actions: ['SELECT'], updates: [] },
  { table: hiringRounds, actions: ['SELECT', 'INSERT'], updates: [] },
  {
    table: hiringEntries,
    actions: ['SELECT', 'INSERT'],
    updates: [hiringEntries.remindedAt],
  },
  { table: hiringEvents, actions: ['SELECT', 'INSERT', 'DELETE'], updates: [] },
  { table: organizations, actions: ['SELECT'], updates: [] },
  // 담당자 삭제와 발행이 겹치지 않게 FOR SHARE로 잠그려면 한 컬럼의 UPDATE가 필요하다.
  { table: memberships, actions: ['SELECT'], updates: [memberships.createdAt] },
  { table: exams, actions: ['SELECT', 'INSERT'], updates: [] },
  {
    table: examInvites,
    actions: ['SELECT', 'INSERT'],
    updates: [
      examInvites.userId,
      examInvites.claimedAt,
      examInvites.state,
      examInvites.startedAt,
      examInvites.finishedAt,
      examInvites.withdrawnAt,
    ],
  },
  { table: examConsents, actions: ['SELECT', 'INSERT'], updates: [] },
  {
    table: assessmentPlans,
    actions: ['SELECT', 'INSERT'],
    updates: [
      assessmentPlans.examId,
      assessmentPlans.revision,
      assessmentPlans.definition,
      assessmentPlans.updatedAt,
    ],
  },
  {
    table: assessmentRuns,
    actions: ['SELECT', 'INSERT', 'DELETE'],
    updates: [
      assessmentRuns.traces,
      assessmentRuns.results,
      assessmentRuns.revision,
      assessmentRuns.frozenAt,
    ],
  },
  { table: assessmentReviews, actions: ['SELECT', 'INSERT'], updates: [] },
  // 보관 기간이 지났거나 동의를 철회한 시험의 풀이를 지운다. 저장하는 것은 웹이다.
  { table: attemptSnapshots, actions: ['SELECT', 'DELETE'], updates: [] },
  { table: proctoringAccessLogs, actions: ['INSERT'], updates: [] },
] as const;

/** 실제 API 연결의 search_path와 권한으로 검사한다. 데이터는 읽거나 변경하지 않는다. */
export async function checkAssessmentAccess(db: Database): Promise<void> {
  const checks: SQL[] = [
    sql`has_column_privilege('hiring_trials','person_id','SELECT')`,
  ];
  for (const { table, actions, updates } of ACCESS) {
    const name = getTableName(table);
    for (const action of actions) {
      checks.push(sql`has_table_privilege(${name}, ${action})`);
    }
    for (const column of updates) {
      checks.push(sql`has_column_privilege(${name}, ${column.name}, 'UPDATE')`);
    }
  }
  const { rows } = await db.execute<{ ready: boolean }>(
    sql`select ${sql.join(checks, sql` and `)} as ready`,
  );
  if (!rows[0]?.ready) {
    throw new Error('기업 시험용 테이블의 API 계정 권한을 확인하세요.');
  }
}

/** 운영자가 마이그레이션할 때 지정한 API 계정에만 적용한다. */
export async function grantAssessmentAccess(
  db: Database,
  role: string,
): Promise<void> {
  if (
    !/^[a-zA-Z_][a-zA-Z0-9_-]{0,62}$/.test(role) ||
    role.toLowerCase() === 'public'
  ) {
    throw new Error('API_DB_ROLE에 API 전용 DB 계정 이름을 지정하세요.');
  }
  const grants = ACCESS.map(({ table, actions, updates }) => {
    const permissions = actions.map((action) => sql.raw(action));
    if (updates.length) {
      const columns = updates.map((column) => sql.identifier(column.name));
      permissions.push(sql`UPDATE (${sql.join(columns, sql`, `)})`);
    }
    return sql`GRANT ${sql.join(permissions, sql`, `)}
      ON public.${sql.identifier(getTableName(table))} TO ${sql.identifier(role)}`;
  });
  // 삭제 보호에 필요한 연결 여부만 읽는다. 체험 토큰과 응답은 권한에서 제외한다.
  grants.push(
    sql`GRANT SELECT (person_id) ON public.hiring_trials TO ${sql.identifier(role)}`,
  );
  await db.transaction(async (tx) => {
    await tx.execute(sql.join(grants, sql`; `));
  });
}
