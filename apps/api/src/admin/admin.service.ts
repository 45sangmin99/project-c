import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AdminMembers,
  AdminOrganizations,
  AdminOverview,
  Created,
  OrganizationInput,
} from '@project-c/contracts';
import {
  adminLogs,
  type Database,
  examInvites,
  exams,
  identityUsers,
  memberships,
  organizations,
} from '@project-c/database';
import { and, asc, count, eq, ilike, inArray, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { isOpenToday } from '../exams/korean-date.js';

const MAX_MEMBERS = 100;
const MAX_ORGANIZATIONS = 500;

interface Reviewer {
  readonly organizationId: string;
  readonly userId: string;
}

/** 지원자의 이름과 기록은 읽지 않는다. 응시는 수만 센다. */
@Injectable()
export class AdminService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async findOverview(): Promise<AdminOverview> {
    const [[members], [companies], [reviewers], [tests], [applicants]] =
      await Promise.all([
        this.db
          .select({
            total: count(),
            recent: countWhere(
              sql`${identityUsers.createdAt} > now() - interval '7 days'`,
            ),
          })
          .from(identityUsers),
        this.db.select({ total: count() }).from(organizations),
        this.db
          .select({
            total: sql`count(distinct ${memberships.userId})`.mapWith(Number),
          })
          .from(memberships),
        this.db
          .select({ total: count(), open: countWhere(isOpenToday) })
          .from(exams),
        this.db
          .select({
            notStarted: countWhere(sql`${examInvites.state} = 'not-started'`),
            inProgress: countWhere(sql`${examInvites.state} = 'in-progress'`),
            completed: countWhere(sql`${examInvites.state} = 'completed'`),
          })
          .from(examInvites),
      ]);
    return {
      memberCount: members.total,
      newMemberCount: members.recent,
      organizationCount: companies.total,
      reviewerCount: reviewers.total,
      examCount: tests.total,
      openExamCount: tests.open,
      applicants: {
        notStarted: applicants.notStarted,
        inProgress: applicants.inProgress,
        completed: applicants.completed,
      },
    };
  }

  async findMembers(name: string): Promise<AdminMembers> {
    const rows = await this.db
      .select({
        id: identityUsers.id,
        name: identityUsers.name,
        provider: identityUsers.provider,
        role: identityUsers.role,
        createdAt: identityUsers.createdAt,
      })
      .from(identityUsers)
      .where(
        name === ''
          ? undefined
          : ilike(identityUsers.name, `%${escapeLike(name)}%`),
      )
      .orderBy(
        sql`${identityUsers.createdAt} desc nulls last`,
        asc(identityUsers.name),
        asc(identityUsers.id),
      )
      .limit(MAX_MEMBERS + 1);
    const members = rows.slice(0, MAX_MEMBERS);
    const joined =
      members.length === 0
        ? []
        : await this.db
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
            .where(
              inArray(
                memberships.userId,
                members.map(({ id }) => id),
              ),
            )
            .orderBy(asc(organizations.name), asc(organizations.id));
    return {
      members: members.map(({ role, createdAt, ...member }) => ({
        id: member.id,
        name: member.name,
        provider: member.provider,
        isAdmin: role === 'admin',
        joinedAt: createdAt?.toISOString() ?? null,
        organizations: joined
          .filter(({ userId }) => userId === member.id)
          .map((organization) => ({
            id: organization.id,
            name: organization.name,
          })),
      })),
      hasMore: rows.length > MAX_MEMBERS,
    };
  }

  async findOrganizations(): Promise<AdminOrganizations> {
    const [found, reviewers] = await Promise.all([
      this.db
        .select({
          id: organizations.id,
          name: organizations.name,
          contact: organizations.contact,
          examCount: count(exams.id),
        })
        .from(organizations)
        .leftJoin(exams, eq(exams.organizationId, organizations.id))
        .groupBy(organizations.id)
        .orderBy(asc(organizations.name), asc(organizations.id))
        .limit(MAX_ORGANIZATIONS),
      this.db
        .select({
          organizationId: memberships.organizationId,
          id: identityUsers.id,
          name: identityUsers.name,
          provider: identityUsers.provider,
        })
        .from(memberships)
        .innerJoin(identityUsers, eq(identityUsers.id, memberships.userId))
        .orderBy(asc(identityUsers.name), asc(identityUsers.id)),
    ]);
    return {
      organizations: found.map(({ id, name, contact, examCount }) => ({
        id,
        name,
        contact,
        examCount,
        reviewers: reviewers
          .filter(({ organizationId }) => organizationId === id)
          .map((reviewer) => ({
            id: reviewer.id,
            name: reviewer.name,
            provider: reviewer.provider,
          })),
      })),
    };
  }

  createOrganization(
    adminId: string,
    { name, contact }: OrganizationInput,
  ): Promise<Created> {
    return this.db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(organizations)
        .values({ name, contact })
        .returning({ id: organizations.id });
      await tx.insert(adminLogs).values({
        adminId,
        action: 'organization-created',
        targetId: id,
        detail: { name, contact },
      });
      return { id };
    });
  }

  async updateOrganization(
    adminId: string,
    organizationId: string,
    { name, contact }: OrganizationInput,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(organizations)
        .set({ name, contact })
        .where(eq(organizations.id, organizationId))
        .returning({ id: organizations.id });
      if (!updated) {
        throw new NotFoundException('없는 기업입니다.');
      }
      await tx.insert(adminLogs).values({
        adminId,
        action: 'organization-updated',
        targetId: organizationId,
        detail: { name, contact },
      });
    });
  }

  /** 이미 담당자면 아무것도 바꾸지 않는다. */
  async addReviewer(
    adminId: string,
    { organizationId, userId }: Reviewer,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // 없는 기업이나 회원이면 넣을 행이 없다. 외래 키 오류 대신 404로 답한다.
      const [target] = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .innerJoin(identityUsers, eq(identityUsers.id, userId))
        .where(eq(organizations.id, organizationId));
      if (!target) {
        throw new NotFoundException('없는 기업이나 회원입니다.');
      }
      const added = await tx
        .insert(memberships)
        .values({ organizationId, userId })
        .onConflictDoNothing()
        .returning({ userId: memberships.userId });
      if (added.length > 0) {
        await tx.insert(adminLogs).values({
          adminId,
          action: 'reviewer-added',
          targetId: organizationId,
          userId,
        });
      }
    });
  }

  /** 이미 담당자가 아니면 아무것도 바꾸지 않는다. */
  async removeReviewer(
    adminId: string,
    { organizationId, userId }: Reviewer,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const removed = await tx
        .delete(memberships)
        .where(
          and(
            eq(memberships.organizationId, organizationId),
            eq(memberships.userId, userId),
          ),
        )
        .returning({ userId: memberships.userId });
      if (removed.length > 0) {
        await tx.insert(adminLogs).values({
          adminId,
          action: 'reviewer-removed',
          targetId: organizationId,
          userId,
        });
      }
    });
  }
}

function countWhere(condition: ReturnType<typeof sql>) {
  return sql`count(*) filter (where ${condition})`.mapWith(Number);
}

/** 검색어의 %와 _가 아무 글자나 뜻하지 않게 한다. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}
