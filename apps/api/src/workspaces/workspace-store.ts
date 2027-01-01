import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type Database,
  workspaces as w,
  workspaceTasks as t,
  workspaceTickets as tickets,
} from '@project-c/database';
import { and, eq, exists, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { collectorCredential } from './collector-credential.js';
import { WorkspaceConfig } from './workspace-config.js';
import {
  type Attempt,
  type Task,
  assertOwner,
  canConnect,
  isWorking,
  fail,
  hash,
  required,
} from './workspace-policy.js';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type Owner = string | { readonly guestId: string };

export function ownerOf(a: Attempt): Owner {
  return a.guestId ? { guestId: a.guestId } : required(a.userId);
}

export function ownedBy(owner: Owner) {
  return typeof owner === 'string'
    ? eq(w.userId, owner)
    : eq(w.guestId, owner.guestId);
}

export function liveTrial() {
  return and(
    isNull(w.trialRevokedAt),
    sql`(${w.trialExpiresAt} is null or ${w.trialExpiresAt} > clock_timestamp())`,
  );
}

export const current = (a: Attempt) =>
  and(
    eq(w.id, a.id),
    ownedBy(ownerOf(a)),
    a.guestId && !a.trialRevokedAt ? isNull(w.trialRevokedAt) : undefined,
    eq(w.generation, a.generation),
    eq(w.state, a.state),
  );
export const sameTask = (a: Attempt) =>
  and(eq(t.attemptId, a.id), eq(t.generation, a.generation));

@Injectable()
export class WorkspaceStore {
  constructor(
    @Inject(DATABASE) readonly db: Database,
    private readonly config: WorkspaceConfig,
  ) {}

  async owned(userId: Owner, id: string): Promise<Attempt> {
    const [item] = await this.db
      .select()
      .from(w)
      .where(
        and(
          eq(w.id, id),
          ownedBy(userId),
          typeof userId === 'string' ? undefined : liveTrial(),
        ),
      )
      .limit(1);
    return assertOwner(item);
  }

  async task(a: Attempt): Promise<Task> {
    const [item] = await this.db.select().from(t).where(sameTask(a)).limit(1);
    return required(item);
  }

  async find(id: string): Promise<Attempt | null> {
    const [a] = await this.db.select().from(w).where(eq(w.id, id)).limit(1);
    return a ?? null;
  }

  async consume(userId: Owner, id: string, ticket: string): Promise<Attempt> {
    return this.db.transaction(async (tx) => {
      const [a] = await tx
        .select()
        .from(w)
        .where(
          and(
            eq(w.id, id),
            ownedBy(userId),
            typeof userId === 'string' ? undefined : liveTrial(),
          ),
        )
        .for('update');
      if (
        !a ||
        !canConnect(a) ||
        a.runtime !== this.config.runtime ||
        (a.runtime === 'kubernetes' && a.runtimeId !== this.config.runtimeId)
      )
        fail('FORBIDDEN', '입장 가능한 응시가 아닙니다.', 403);
      if (a.runtime === 'kubernetes') {
        const [ready] = await tx
          .select({ id: t.launchId })
          .from(t)
          .where(
            and(
              sameTask(a),
              eq(t.taskId, required(a.taskId)),
              isNull(t.closedAt),
              eq(t.ready, true),
              isNotNull(t.internalIp),
            ),
          );
        if (!ready) fail('PREPARING', '작업 환경을 준비하고 있습니다.', 503);
      }
      const result = await tx
        .delete(tickets)
        .where(
          and(
            eq(tickets.attemptId, id),
            eq(tickets.generation, a.generation),
            eq(tickets.hash, hash(ticket)),
            gt(tickets.expiresAt, new Date()),
          ),
        )
        .returning({ id: tickets.attemptId });
      if (!result.length) fail('TICKET', '접속권이 만료되었습니다.', 401);
      return a;
    });
  }

  // 실행기나 자식 셸에 전달하지 않는다. 회수 또는 세대 변경 시 이전 값은 무효다.
  collectorToken(a: Attempt): string {
    if (a.runtime === 'kubernetes')
      return collectorCredential(this.config.signingKey, a.id, a.generation);
    return createHmac('sha256', this.config.signingKey)
      .update(
        JSON.stringify(['collector', a.id, a.generation, required(a.taskId)]),
      )
      .digest('base64url');
  }
  async collector(
    id: string,
    taskId: string | undefined,
    auth: string | undefined,
  ): Promise<Attempt> {
    this.config.ensureEnabled();
    if (!taskId || !auth || !/^Bearer [\w-]{43}$/.test(auth))
      fail('AUTH', '인증이 필요합니다.', 401);
    const [a] = await this.db
      .select()
      .from(w)
      .where(
        and(
          eq(w.id, id),
          eq(w.taskId, taskId),
          isNull(w.endedAt),
          isNull(w.trialRevokedAt),
          this.config.runtime === 'kubernetes'
            ? and(
                eq(w.runtimeId, this.config.runtimeId),
                exists(
                  this.db
                    .select({ id: t.launchId })
                    .from(t)
                    .where(
                      and(
                        eq(t.attemptId, w.id),
                        eq(t.generation, w.generation),
                        eq(t.taskId, taskId),
                        isNull(t.closedAt),
                      ),
                    ),
                ),
              )
            : undefined,
        ),
      )
      .limit(1);
    if (
      !a ||
      a.runtime !== this.config.runtime ||
      !timingSafeEqual(
        Buffer.from(auth.slice(7)),
        Buffer.from(this.collectorToken(a)),
      )
    ) {
      fail('FORBIDDEN', '현재 실행 중인 태스크만 접근할 수 있습니다.', 403);
    }
    return a;
  }
  async update(a: Attempt, values: Partial<Attempt>): Promise<Attempt> {
    const conditions = [current(a)];
    if (a.lease) conditions.push(eq(w.lease, a.lease));
    if (a.guestId && a.lease && a.state === 'RUNNING') {
      if (values.state === 'SAVING' || values.lastActivityAt !== undefined) {
        conditions.push(
          sql`date_trunc('milliseconds', ${w.lastActivityAt}) is not distinct from ${a.lastActivityAt?.toISOString() ?? null}::timestamptz`,
        );
      }
      if (values.state === 'SAVING' || values.disconnectedAt !== undefined) {
        conditions.push(
          sql`date_trunc('milliseconds', ${w.disconnectedAt}) is not distinct from ${a.disconnectedAt?.toISOString() ?? null}::timestamptz`,
        );
      }
    }
    // 색인을 쓰는 사이 늦은 묶음·백업이 도착하면 다시 조립한다.
    if (values.state === 'SUBMITTED') {
      conditions.push(
        eq(w.lastBatch, a.lastBatch),
        eq(w.lastSequence, a.lastSequence),
        eq(w.logsIncomplete, a.logsIncomplete),
        a.lastCheckpoint
          ? eq(w.lastCheckpoint, a.lastCheckpoint)
          : isNull(w.lastCheckpoint),
        a.taskId ? eq(w.taskId, a.taskId) : isNull(w.taskId),
      );
    }
    const [updated] = await this.db
      .update(w)
      .set(values)
      .where(and(...conditions))
      .returning();
    if (!updated)
      fail('CHANGED', '응시 상태가 변경됐습니다. 다시 확인해 주세요.');
    return updated;
  }
  async activity(a: Attempt): Promise<void> {
    if (!a.guestId || !isWorking(a)) return;
    await this.db
      .update(w)
      .set({ lastActivityAt: new Date() })
      .where(and(current(a), liveTrial()));
  }

  async presence(a: Attempt, connected: boolean): Promise<void> {
    await this.db
      .update(w)
      .set({
        disconnectedAt: connected
          ? null
          : sql`coalesce(${w.disconnectedAt},now())`,
      })
      .where(
        and(eq(w.id, a.id), eq(w.generation, a.generation), isNull(w.endedAt)),
      );
  }
}
