import {
  proctoringPhones,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import { and, eq, isNotNull, lt, or, type SQL, sql } from 'drizzle-orm';
import { isNotExpired } from './session-state.js';

/** 끝내지 않은 응시에서 이만큼 소식이 없으면 나간 것으로 본다. */
export const ABANDONED_AFTER_MINUTES = 30;

const lastUploadedAt = sql`(select max(${proctoringSegments.uploadedAt}) from ${proctoringSegments} where ${proctoringSegments.sessionId} = ${proctoringSessions.id})`;
const lastSeenAt = sql`(select max(${proctoringPhones.seenAt}) from ${proctoringPhones} where ${proctoringPhones.sessionId} = ${proctoringSessions.id})`;

/**
 * 지금 응시하고 있는지. 끝내지 않았고, 조각이 올라오거나 휴대폰이 알린 지 30분이 지나지 않았다.
 * Drizzle이 select의 컬럼에서 테이블 이름을 빼면 다른 뜻이 되므로 where에서만 쓴다.
 */
export const isInProgress: SQL | undefined = and(
  sql`${proctoringSessions.startedAt} is not null`,
  sql`${proctoringSessions.endedAt} is null`,
  // greatest는 null을 빼고 고른다.
  sql`greatest(${proctoringSessions.startedAt}, ${lastUploadedAt}, ${lastSeenAt}) > now() - make_interval(mins => ${ABANDONED_AFTER_MINUTES})`,
);

export interface Attempt {
  readonly id: string;
  /** 연습이면 null이다. */
  readonly inviteToken: string | null;
  readonly startedAt: Date;
}

/** 이 응시와, 같은 초대로 먼저 시작한 응시 */
export function isSameOrEarlierAttempt({
  id,
  inviteToken,
  startedAt,
}: Attempt): SQL | undefined {
  return and(
    isNotExpired,
    isNotNull(proctoringSessions.startedAt),
    or(
      // DB의 시각은 Date보다 자세해서, 이 응시는 시각 대신 ID로 고른다.
      eq(proctoringSessions.id, id),
      inviteToken === null
        ? undefined
        : and(
            eq(proctoringSessions.inviteToken, inviteToken),
            lt(proctoringSessions.startedAt, startedAt),
          ),
    ),
  );
}
