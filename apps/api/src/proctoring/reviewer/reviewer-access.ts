import { Inject, Injectable } from '@nestjs/common';
import {
  type Database,
  examInvites,
  exams,
  memberships,
  proctoringSessions,
} from '@project-c/database';
import { and, countDistinct, eq, inArray, type SQL } from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';

/** 담당자는 자기가 속한 기업의 시험에 초대한 지원자만 볼 수 있다. 권한은 요청마다 DB에서 확인한다. */
@Injectable()
export class ReviewerAccess {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** 하나라도 다른 기업의 초대이거나 없는 초대면 false다. */
  async canReviewInvites(
    userId: string,
    inviteTokens: readonly string[],
  ): Promise<boolean> {
    const tokens = [...new Set(inviteTokens)];
    if (tokens.length === 0) {
      return false;
    }
    const [{ count }] = await this.db
      .select({ count: countDistinct(examInvites.token) })
      .from(examInvites)
      .innerJoin(exams, eq(exams.id, examInvites.examId))
      .innerJoin(
        memberships,
        eq(memberships.organizationId, exams.organizationId),
      )
      .where(
        and(eq(memberships.userId, userId), inArray(examInvites.token, tokens)),
      );
    return count === tokens.length;
  }

  /** 연습에는 초대가 없으므로 담당자가 볼 수 없다. */
  async canReviewSession(userId: string, sessionId: string): Promise<boolean> {
    const [session] = await this.db
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(
        and(eq(proctoringSessions.id, sessionId), this.isReviewedBy(userId)),
      );
    return session !== undefined;
  }

  /** proctoring_sessions를 읽는 쿼리의 where에 넣는다. 이 담당자가 볼 수 있는 감독만 남는다. */
  isReviewedBy(userId: string): SQL {
    return inArray(
      proctoringSessions.inviteToken,
      this.db
        .select({ token: examInvites.token })
        .from(examInvites)
        .innerJoin(exams, eq(exams.id, examInvites.examId))
        .innerJoin(
          memberships,
          eq(memberships.organizationId, exams.organizationId),
        )
        .where(eq(memberships.userId, userId)),
    );
  }
}
