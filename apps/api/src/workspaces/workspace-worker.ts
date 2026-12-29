import { randomUUID } from 'node:crypto';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  workspaceConsents as consents,
  workspaceTickets as tickets,
  workspaces as w,
} from '@project-c/database';
import { and, asc, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.js';
import {
  type Attempt,
  elapsed,
  expired,
  loginExpired,
  recoveryWindow,
} from './workspace-policy.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore } from './workspace-store.js';
import { WorkspaceSubmission } from './workspace-submission.js';

@Injectable()
export class WorkspaceWorker
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private timer?: NodeJS.Timeout;
  private busy = false;
  private readonly logger = new Logger(WorkspaceWorker.name);
  private readonly pending = new Set<Promise<void>>();
  private lastClean = 0;
  constructor(
    private readonly config: WorkspaceConfig,
    private readonly store: WorkspaceStore,
    private readonly lifecycle: WorkspaceLifecycle,
    private readonly submission: WorkspaceSubmission,
    private readonly files: WorkspaceStorage,
  ) {}
  onApplicationBootstrap(): void {
    if (!this.config.enabled) return;
    this.config.settings();
    this.timer = setInterval(
      () =>
        void this.tick().catch(() => this.logger.error('응시 상태 조회 실패')),
      1000,
    );
    this.timer.unref();
  }
  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await Promise.allSettled(this.pending);
  }
  private async clean(): Promise<void> {
    await this.store.db
      .delete(tickets)
      .where(lte(tickets.expiresAt, new Date()));
    const rows = await this.store.db
      .select({ userId: consents.userId })
      .from(consents)
      .where(eq(consents.erasePending, true))
      .orderBy(asc(consents.revokedAt))
      .limit(10);
    await Promise.all(
      rows.map(async (row) => {
        await this.files.eraseTraining(row.userId);
        await this.store.db
          .update(consents)
          .set({ erasePending: false })
          .where(eq(consents.userId, row.userId));
      }),
    );
  }
  async tick(): Promise<void> {
    if (this.busy || this.pending.size >= 32) return;
    this.busy = true;
    try {
      const now = new Date();
      const due = await this.store.db.transaction(async (tx) => {
        const candidates = await tx
          .select({ id: w.id })
          .from(w)
          .where(
            and(
              isNull(w.cleanedAt),
              lte(w.wakeAt, now),
              or(isNull(w.leaseUntil), lte(w.leaseUntil, now)),
            ),
          )
          .orderBy(asc(w.wakeAt))
          .limit(32 - this.pending.size)
          .for('update', { skipLocked: true });
        if (!candidates.length) return [];
        return tx
          .update(w)
          .set({
            lease: randomUUID(),
            leaseUntil: new Date(Date.now() + 120000),
          })
          .where(
            inArray(
              w.id,
              candidates.map((row) => row.id),
            ),
          )
          .returning();
      });
      for (const attempt of due) {
        const work = this.run(attempt)
          .catch(() => this.logger.error('응시 작업 처리 실패 ' + attempt.id))
          .finally(() => this.pending.delete(work));
        this.pending.add(work);
      }
      if (Date.now() - this.lastClean >= 60000) {
        this.lastClean = Date.now();
        await this.clean();
      }
    } finally {
      this.busy = false;
    }
  }
  private async run(a: Attempt): Promise<void> {
    if (!a.lease) return;
    const owned = and(eq(w.id, a.id), eq(w.lease, a.lease));
    const refresh = setInterval(
      () =>
        void this.store.db
          .update(w)
          .set({ leaseUntil: new Date(Date.now() + 120000) })
          .where(owned)
          .catch(() => this.logger.warn('응시 작업 임대 연장 실패 ' + a.id)),
      30000,
    );
    try {
      await this.step(a);
    } catch {
      this.logger.warn('응시 작업 재시도 ' + a.state + ' ' + a.id);
    } finally {
      clearInterval(refresh);
      const interval =
        a.state === 'AWAY' && !a.taskId
          ? 15000
          : a.state === 'RUNNING'
            ? 5000
            : a.state === 'PREPARING'
              ? // 사람이 기다리고 있으므로 작업자가 도는 1초마다 확인한다.
                500
              : 2000;
      const delay =
        a.deadlineAt && !a.pausedAt && !a.endedAt && a.state !== 'SUBMITTING'
          ? Math.min(interval, Math.max(0, a.deadlineAt.getTime() - Date.now()))
          : interval;
      await this.store.db
        .update(w)
        .set({
          lease: null,
          leaseUntil: null,
          wakeAt: sql`case when ${w.cleanedAt} is not null then null
        when ${w.state}<>${a.state} then now() else now()+${delay} * interval '1 millisecond' end`,
        })
        .where(owned);
    }
  }
  async step(a: Attempt): Promise<void> {
    if (a.endedAt) return this.lifecycle.retire(a);
    if (a.state === 'SUBMITTING') return this.submission.finish(a);
    if (elapsed(a.faultAt) >= recoveryWindow)
      return this.lifecycle.invalidate(
        a,
        '10분 안에 복구하지 못했습니다. 다시 응시할 수 있습니다.',
      );
    if (!a.pausedAt && expired(a.deadlineAt))
      return this.submission.automatic(a);
    if (a.state === 'READY' && loginExpired(a)) {
      if (!a.startedAt) {
        await this.store.update(a, {
          state: 'ABANDONED',
          endedAt: new Date(),
          notice: '로그인 준비 시간이 끝났습니다.',
        });
      } else {
        // 복구 로그인 창이 끝나면 시간 정지를 해제하고 파일을 보존한다.
        const deadlineAt = a.deadlineAt
          ? new Date(a.deadlineAt.getTime() + elapsed(a.pausedAt))
          : null;
        await this.store.update(a, {
          state: 'AWAY',
          pausedAt: null,
          faultAt: null,
          deadlineAt,
          notice: '로그인 시간이 끝나 재입장이 필요합니다.',
        });
      }
      return;
    }
    if (a.state === 'PREPARING') return this.lifecycle.prepare(a);
    if (a.state === 'RECOVERING') return this.lifecycle.replace(a);
    if (a.state === 'SAVING') {
      if (elapsed(a.heartbeatAt) >= 60000) {
        await this.lifecycle.monitor(a);
        const latest = await this.store.owned(a.userId, a.id);
        if (latest.state !== 'SAVING') return;
      }
      return this.submission.park(a);
    }
    if (a.state === 'AWAY') {
      if (a.taskId) await this.lifecycle.retire(a);
      return;
    }
    return this.lifecycle.monitor(a);
  }
}
