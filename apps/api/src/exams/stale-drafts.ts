import { EXAM_DRAFT_KEY_PREFIX } from '@project-c/contracts';
import {
  attemptSnapshots,
  type Database,
  examInvites,
  exams,
} from '@project-c/database';
import {
  and,
  eq,
  exists,
  isNotNull,
  not,
  notExists,
  type SQL,
  sql,
} from 'drizzle-orm';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** 시작한 응시의 보관 기간이 지났거나 지원자가 동의를 철회했는지. 시작하지 않은 초대는 철회했을 때만 참이다. */
const isOver = sql<boolean>`(${examInvites.withdrawnAt} is not null or coalesce(coalesce(${examInvites.finishedAt}, ${examInvites.startedAt}) + make_interval(days => ${exams.retentionDays}) < now(), false))`;

/**
 * 기업 시험의 풀이 화면이 저장한 초안과 답을 지운다. 회원을 주지 않으면 모든 회원의 것을 본다.
 * 초안은 회원과 문제로만 구별하므로, 같은 문제로 본 다른 시험이 아직 보관 중이면 남긴다.
 */
export async function deleteStaleDrafts(
  db: Database | Transaction,
  userId?: string,
): Promise<void> {
  const isSameDraft = and(
    eq(examInvites.userId, attemptSnapshots.userId),
    eq(
      attemptSnapshots.key,
      sql`${EXAM_DRAFT_KEY_PREFIX}::text || ${exams.problemId}`,
    ),
  );
  const findInvites = (condition: SQL | undefined) =>
    db
      .select({ id: examInvites.id })
      .from(examInvites)
      .innerJoin(exams, eq(exams.id, examInvites.examId))
      .where(and(isSameDraft, condition));
  await db
    .delete(attemptSnapshots)
    .where(
      and(
        userId === undefined ? undefined : eq(attemptSnapshots.userId, userId),
        exists(findInvites(isOver)),
        notExists(
          findInvites(and(isNotNull(examInvites.startedAt), not(isOver))),
        ),
      ),
    );
}
