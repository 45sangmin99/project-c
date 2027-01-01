import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AdminMember,
  AdminMemberDetail,
  AdminMemberQuery,
  AdminMembers,
  SuspendMember,
} from '@project-c/contracts';
import {
  adminLogs,
  authoredProblems,
  type Database,
  examInvites,
  exams,
  identitySuspensions,
  identityUsers,
  memberships,
  organizations,
} from '@project-c/database';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  ne,
  not,
  sql,
} from 'drizzle-orm';
import { OperatorAccess } from './operator-access.js';
import { toReviewSummary as toSummary } from './review-summary.js';

const MAX_MEMBERS = 100;
const MAX_PROBLEMS = 100;
/** 제한 시간이 끝난 뒤 질문에 답하고(10분) 녹화를 마저 올릴 시간 */
const AFTER_EXAM_MINUTES = 30;

/** identitySuspensions를 leftJoin한 쿼리에서 쓴다. */
const isSuspended = sql<boolean>`${isNotNull(identitySuspensions.userId)}`;

/** 회원이 응시한 시험은 관리자에게 보내지 않는다. 정지할 때 끝나는 시각을 정하는 데만 쓴다. */
@Injectable()
export class MembersService {
  constructor(private readonly access: OperatorAccess) {}
  private get db(): Database {
    return this.access.database;
  }

  async findMembers(query: AdminMemberQuery): Promise<AdminMembers> {
    const rows = await this.db
      .select({
        id: identityUsers.id,
        name: identityUsers.name,
        provider: identityUsers.provider,
        role: identityUsers.role,
        createdAt: identityUsers.createdAt,
        isSuspended,
      })
      .from(identityUsers)
      .leftJoin(
        identitySuspensions,
        eq(identitySuspensions.userId, identityUsers.id),
      )
      .where(this.matchMember(query))
      .orderBy(
        sql`${identityUsers.createdAt} desc nulls last`,
        asc(identityUsers.name),
        asc(identityUsers.id),
      )
      .limit(MAX_MEMBERS + 1);
    const members = rows.slice(0, MAX_MEMBERS);
    const joined = await this.findJoined(members.map(({ id }) => id));
    return {
      members: members.map((member) => toMember(member, joined)),
      hasMore: rows.length > MAX_MEMBERS,
    };
  }

  async findMember(memberId: string): Promise<AdminMemberDetail> {
    const [row] = await this.db
      .select({
        id: identityUsers.id,
        name: identityUsers.name,
        provider: identityUsers.provider,
        role: identityUsers.role,
        createdAt: identityUsers.createdAt,
        isSuspended,
        suspension: {
          reason: identitySuspensions.reason,
          suspendedAt: identitySuspensions.createdAt,
          effectiveAt: identitySuspensions.effectiveAt,
        },
      })
      .from(identityUsers)
      .leftJoin(
        identitySuspensions,
        eq(identitySuspensions.userId, identityUsers.id),
      )
      .where(eq(identityUsers.id, memberId));
    if (!row) {
      throw new NotFoundException('없는 회원입니다.');
    }
    const [joined, problems, [drafts]] = await Promise.all([
      this.findJoined([memberId]),
      this.db
        .select({
          id: authoredProblems.id,
          title: sql<string>`${authoredProblems.content} ->> 'title'`,
          state: authoredProblems.state,
          requestedAt: authoredProblems.requestedAt,
          decidedAt: authoredProblems.decidedAt,
        })
        .from(authoredProblems)
        .where(
          and(
            eq(authoredProblems.authorId, memberId),
            ne(authoredProblems.state, 'draft'),
          ),
        )
        .orderBy(desc(authoredProblems.requestedAt), asc(authoredProblems.id))
        .limit(MAX_PROBLEMS),
      this.db
        .select({ total: count() })
        .from(authoredProblems)
        .where(
          and(
            eq(authoredProblems.authorId, memberId),
            eq(authoredProblems.state, 'draft'),
          ),
        ),
    ]);
    const { suspension } = row;
    return {
      ...toMember(row, joined),
      suspension: suspension && {
        reason: suspension.reason,
        suspendedAt: suspension.suspendedAt.toISOString(),
        effectiveAt: suspension.effectiveAt.toISOString(),
      },
      problems: problems.map(toSummary),
      draftCount: drafts.total,
    };
  }

  /** 응시 중이면 그 시험이 끝날 시각부터 적용한다. 끝내지 않고 둔 시험 때문에 정지가 계속 미뤄지지는 않는다. */
  async suspend(
    adminId: string,
    memberId: string,
    { reason }: SuspendMember,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [member] = await tx
        .select({ role: identityUsers.role })
        .from(identityUsers)
        .where(eq(identityUsers.id, memberId));
      if (!member) {
        throw new NotFoundException('없는 회원입니다.');
      }
      // 자기 자신도 관리자라 여기서 함께 막힌다.
      if (member.role === 'admin') {
        throw new ConflictException('관리자는 정지할 수 없습니다.');
      }
      const [{ endsAt }] = await tx
        .select({
          endsAt:
            sql`max(${examInvites.startedAt} + make_interval(mins => ${exams.timeLimitMinutes} + ${AFTER_EXAM_MINUTES}::int))`.mapWith(
              examInvites.startedAt,
            ),
        })
        .from(examInvites)
        .innerJoin(exams, eq(exams.id, examInvites.examId))
        .where(
          and(
            eq(examInvites.userId, memberId),
            eq(examInvites.state, 'in-progress'),
          ),
        );
      const now = new Date();
      const suspended = await tx
        .insert(identitySuspensions)
        .values({
          userId: memberId,
          reason,
          effectiveAt: endsAt !== null && endsAt > now ? endsAt : now,
          createdAt: now,
        })
        .onConflictDoNothing()
        .returning({ userId: identitySuspensions.userId });
      if (suspended.length === 0) {
        throw new ConflictException('이미 정지한 회원입니다.');
      }
      await tx.insert(adminLogs).values({
        adminId,
        action: 'member-suspended',
        targetId: memberId,
        detail: { reason },
      });
    });
  }

  /** 정지하지 않은 회원이면 아무것도 바꾸지 않는다. */
  async restore(adminId: string, memberId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const restored = await tx
        .delete(identitySuspensions)
        .where(eq(identitySuspensions.userId, memberId))
        .returning({ userId: identitySuspensions.userId });
      if (restored.length > 0) {
        await tx.insert(adminLogs).values({
          adminId,
          action: 'member-restored',
          targetId: memberId,
        });
      }
    });
  }

  private async findJoined(
    memberIds: readonly string[],
  ): Promise<readonly JoinedOrganization[]> {
    if (memberIds.length === 0) {
      return [];
    }
    return this.db
      .select({
        userId: memberships.userId,
        id: organizations.id,
        name: organizations.name,
      })
      .from(memberships)
      .innerJoin(
        organizations,
        eq(organizations.id, memberships.organizationId),
      )
      .where(inArray(memberships.userId, [...memberIds]))
      .orderBy(asc(organizations.name), asc(organizations.id));
  }

  private matchMember({
    q,
    kind,
    provider,
    organizationId,
    status,
  }: AdminMemberQuery) {
    const isReviewer = exists(
      this.db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(eq(memberships.userId, identityUsers.id)),
    );
    const kinds = {
      admin: eq(identityUsers.role, 'admin'),
      reviewer: isReviewer,
      member: and(eq(identityUsers.role, 'user'), not(isReviewer)),
    };
    return and(
      q === '' ? undefined : ilike(identityUsers.name, `%${escapeLike(q)}%`),
      kind && kinds[kind],
      provider && eq(identityUsers.provider, provider),
      status && (status === 'suspended' ? isSuspended : not(isSuspended)),
      organizationId === undefined
        ? undefined
        : inArray(
            identityUsers.id,
            this.db
              .select({ userId: memberships.userId })
              .from(memberships)
              .where(eq(memberships.organizationId, organizationId)),
          ),
    );
  }
}

interface JoinedOrganization {
  readonly userId: string;
  readonly id: string;
  readonly name: string;
}

interface MemberRow extends Pick<
  typeof identityUsers.$inferSelect,
  'id' | 'name' | 'provider' | 'role' | 'createdAt'
> {
  readonly isSuspended: boolean;
}

function toMember(
  row: MemberRow,
  joined: readonly JoinedOrganization[],
): AdminMember {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    isAdmin: row.role === 'admin',
    joinedAt: row.createdAt?.toISOString() ?? null,
    isSuspended: row.isSuspended,
    organizations: joined
      .filter(({ userId }) => userId === row.id)
      .map(({ id, name }) => ({ id, name })),
  };
}

/** 검색어의 %와 _가 아무 글자나 뜻하지 않게 한다. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}
