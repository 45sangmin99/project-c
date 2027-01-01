import type { AdminProblemSummary } from '@project-c/contracts';
import type { authoredProblems } from '@project-c/database';

export interface ReviewRow extends Pick<
  typeof authoredProblems.$inferSelect,
  'id' | 'state' | 'requestedAt' | 'decidedAt'
> {
  readonly title: string;
}

/** 신청한 적이 있는 문제의 상태. 작성 중인 문제를 넘기면 오류다. */
export function toReviewSummary({
  id,
  title,
  state,
  requestedAt,
  decidedAt,
}: ReviewRow): Omit<AdminProblemSummary, 'authorName'> {
  if (state === 'draft' || requestedAt === null) {
    throw new Error(`신청하지 않은 문제를 읽었습니다: ${id}`);
  }
  return {
    id,
    title,
    state,
    requestedAt: requestedAt.toISOString(),
    // 다시 신청했으면 지난번에 돌려보낸 시각이 남아 있다.
    decidedAt: state === 'waiting' ? null : (decidedAt?.toISOString() ?? null),
  };
}
