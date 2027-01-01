import { Injectable, Logger } from '@nestjs/common';
import {
  workspaceBatches as batches,
  workspaceTasks as tasks,
  workspaceTickets as tickets,
  workspaces as w,
} from '@project-c/database';
import { and, eq, isNull } from 'drizzle-orm';
import { GatewayLink } from './gateway-link.js';
import { PreparationProgress } from './preparation-progress.js';
import { TaskRuntime } from './task-runtime.js';
import { WorkspaceConfig } from './workspace-config.js';
import {
  type Attempt,
  type Task,
  elapsed,
  fail,
  isBrowserAssessment,
  loginUntil,
  minute,
  required,
  resumedDeadline,
  disconnectWindow,
  recoveryWindow,
  trialIdleWindow,
} from './workspace-policy.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore, current, sameTask } from './workspace-store.js';
import { WorkspaceSubmission } from './workspace-submission.js';

@Injectable()
export class WorkspaceLifecycle {
  private readonly logger = new Logger(WorkspaceLifecycle.name);
  constructor(
    private readonly store: WorkspaceStore,
    private readonly config: WorkspaceConfig,
    private readonly runtime: TaskRuntime,
    private readonly gateway: GatewayLink,
    private readonly files: WorkspaceStorage,
    private readonly submissions: WorkspaceSubmission,
    private readonly progress: PreparationProgress,
  ) {}

  private async launch(a: Attempt, t: Task): Promise<Task> {
    const db = this.store.db;
    if (!t.requestedAt) {
      await db
        .update(tasks)
        .set({ requestedAt: new Date() })
        .where(and(sameTask(a), isNull(tasks.requestedAt)));
    }
    const taskId = await this.runtime.launch(t);
    const [task] = await db
      .update(tasks)
      .set({ taskId })
      .where(sameTask(a))
      .returning();
    // 응답을 기다리는 동안 포기한 경우에도 태스크 테이블에는 식별자를 남겨 회수한다.
    return required(task);
  }

  private async route(
    task: Task,
    stage: Task['stage'],
    ip: string | null = null,
  ) {
    if (!task.podSpec) {
      if (stage) this.progress.set(task, stage);
      return;
    }
    if (task.stage === stage && task.internalIp === ip && task.ready === !!ip)
      return;
    await this.store.db
      .update(tasks)
      .set({ stage, internalIp: ip, ready: !!ip })
      .where(and(eq(tasks.launchId, task.launchId), isNull(tasks.closedAt)));
    await this.runtime.invalidate(task);
  }

  async prepare(a: Attempt): Promise<void> {
    let task = await this.store.task(a);
    if (elapsed(task.createdAt) > (task.podSpec ? 5 : 3) * minute) {
      if (a.startedAt) await this.fault(a, 'unknown');
      else
        await this.invalidate(
          a,
          '실행 환경을 준비하지 못했습니다. 다시 응시해 주세요.',
        );
      return;
    }
    if (!task.taskId) {
      await this.route(task, 'placing');
      task = await this.launch(a, task);
      if (!task.taskId) return;
    }
    const attached = a.taskId
      ? a
      : await this.store.update(a, { taskId: required(task.taskId) });
    const state = await this.runtime.describe(task);
    if (state.state === 'pending') {
      await this.route(task, state.stage);
      return;
    }
    if (state.state === 'stopped' || state.state === 'collector-stopped') {
      if (a.startedAt) await this.fault(attached, 'unknown');
      else
        await this.invalidate(
          attached,
          '실행 환경이 종료되었습니다. 다시 응시해 주세요.',
        );
      return;
    }
    await this.route(task, 'connecting', state.route.ip);
    const ready = await this.gateway.check(attached, 'probe');
    if (!ready.collector) return;
    if (
      a.guestId &&
      (!ready.supportsTrial ||
        ready.provider !== 'pi' ||
        !ready.models.includes('raon-1-mini'))
    ) {
      await this.invalidate(
        attached,
        '이 환경에서는 비회원 체험을 시작할 수 없습니다.',
      );
      return;
    }
    if (a.startedAt) await this.submissions.restore(attached);
    const now = new Date();
    await this.store.update(attached, {
      state: 'READY',
      provider: ready.provider ?? a.provider,
      systemCheckedAt: now,
      prepareUntil: loginUntil(a, now.getTime()),
      heartbeatAt: now,
      loginReady: ready.loginReady,
      disconnectedAt: now,
      notice: a.startedAt
        ? a.guestId
          ? '저장한 파일을 복원했습니다.'
          : '파일을 복원했습니다. 다시 로그인해 주세요.'
        : null,
    });
    this.progress.clear(a.id);
  }

  private async retireTask(a: Attempt): Promise<void> {
    let task = await this.store.task(a);
    if (!task.closedAt) {
      if (!task.podSpec && !task.taskId && task.requestedAt) {
        // 응답을 잃어버렸더라도 회수를 위해 새 태스크를 생성하지 않는다.
        const id = await this.runtime.findRequested(task);
        if (!id && elapsed(task.requestedAt) < 3 * minute)
          fail('PENDING', '실행 요청을 다시 확인합니다.', 503);
        if (id) {
          await this.store.db
            .update(tasks)
            .set({ taskId: id })
            .where(sameTask(a));
          task = { ...task, taskId: id };
        }
      }
      if (task.taskId || (task.podSpec && task.requestedAt)) {
        if (a.taskId && (!task.podSpec || task.ready))
          await this.gateway
            .command(a, 'logout', {}, 5000)
            .catch(() => undefined);
        await this.route(task, null);
        await this.runtime.stop(task);
      }
      await this.store.db
        .update(tasks)
        .set({
          closedAt: new Date(),
          internalIp: null,
          ready: false,
          stage: null,
        })
        .where(sameTask(a));
    }
  }

  async retire(a: Attempt): Promise<void> {
    this.progress.clear(a.id);
    await this.store.db.delete(tickets).where(eq(tickets.attemptId, a.id));
    if (!isBrowserAssessment(a)) await this.retireTask(a);
    if (a.endedAt) {
      await this.files.cleanup(a);
      await this.store.db.transaction(async (tx) => {
        if (a.state !== 'SUBMITTED') {
          await tx.delete(batches).where(eq(batches.attemptId, a.id));
          await tx.delete(tasks).where(eq(tasks.attemptId, a.id));
        }
        await tx
          .update(w)
          .set({
            cleanedAt: new Date(),
            lastCheckpoint: null,
            previousCheckpoint: null,
            lastValid: null,
            ...(a.state === 'SUBMITTED'
              ? {}
              : {
                  lastBatch: 0,
                  lastSequence: 0,
                  lastValidAt: null,
                  submissionRef: null,
                  fallbackAt: null,
                  logsIncomplete: false,
                }),
            taskId: null,
            loginReady: false,
            wakeAt: null,
            provider: a.state === 'SUBMITTED' ? a.provider : null,
            model: a.state === 'SUBMITTED' ? a.model : null,
          })
          .where(current(a));
      });
    } else if (a.state === 'AWAY') {
      await this.store.update(a, { taskId: null });
    }
  }

  async invalidate(a: Attempt, message: string): Promise<void> {
    if (a.guestId && a.startedAt) {
      this.logger.error('체험 환경 복구 실패 ' + a.id);
      if (a.state === 'RUNNING') {
        // 현재 작업 공간이 유일한 사본일 수 있다. 저장 확인 전에 폐기하지 않는다.
        await this.submissions.saveForReturn(a);
        return;
      }
      if (a.lastCheckpoint) {
        if (!a.taskId) await this.retireTask(a);
        await this.submissions.away(
          a,
          '환경 복구에 실패했습니다. 마지막 백업부터 다시 이어 풀 수 있습니다.',
        );
        return;
      }
    }
    await this.store.update(a, {
      state: 'INVALIDATED',
      endedAt: new Date(),
      notice: message,
    });
  }

  // 단순한 OOM 문자열로 사용자의 과실을 추정하지 않는다.
  async fault(
    a: Attempt,
    cause: 'confirmed-user-limit' | 'unknown',
  ): Promise<void> {
    const user = cause === 'confirmed-user-limit' && !!a.startedAt;
    if (user && a.recoveries >= 2) {
      if (a.guestId) {
        this.logger.error('체험 환경 자원 한도 초과 ' + a.id);
        await this.submissions.away(
          a,
          '실행 환경이 종료되었습니다. 마지막 백업부터 다시 이어 풀 수 있습니다.',
        );
        return;
      }
      await this.submissions.automatic(a);
      return;
    }
    const now = new Date();
    await this.gateway.command(a, 'pause', {}, 3500).catch(() => undefined);
    await this.store.update(a, {
      state: 'RECOVERING',
      faultAt: user ? null : (a.faultAt ?? now),
      pausedAt: user ? null : (a.pausedAt ?? now),
      recoveries: a.recoveries + (user ? 1 : 0),
      loginReady: false,
      notice: a.guestId
        ? '작업 환경에 문제가 있어 마지막 백업을 복원하고 있습니다.'
        : user
          ? '자원 한도를 초과해 환경을 복원합니다. 시간은 계속 흐릅니다.'
          : '작업 환경에 문제가 있어 시간을 멈추고 복원하고 있습니다.',
    });
  }

  async replace(a: Attempt): Promise<void> {
    const previous = await this.store.task(a);
    await this.retire(a);
    await this.store.db.transaction(async (tx) => {
      const [changed] = await tx
        .update(w)
        .set({
          state: 'PREPARING',
          generation: a.generation + 1,
          loginReady: false,
          taskId: null,
          heartbeatAt: null,
          disconnectedAt: null,
          prepareUntil: null,
          backupErrorAt: null,
        })
        .where(and(current(a), eq(w.lease, required(a.lease))))
        .returning({ id: w.id });
      if (changed)
        await tx.insert(tasks).values({
          attemptId: a.id,
          generation: a.generation + 1,
          ...this.config.settings(previous, a.provider),
        });
    });
  }
  async monitor(a: Attempt): Promise<void> {
    const lost = elapsed(a.heartbeatAt) >= minute;
    if (lost || a.runtime === 'kubernetes') {
      const task = await this.store.task(a);
      const result = await this.runtime.describe(task);
      if (task.podSpec) {
        if (result.state === 'ready')
          await this.route(task, 'connecting', result.route.ip);
        else {
          await this.route(
            task,
            result.state === 'pending' ? result.stage : null,
          );
          await this.fault(a, 'unknown');
          return;
        }
      }
      if (result.state === 'stopped') {
        await this.fault(
          a,
          result.confirmedLimit ? 'confirmed-user-limit' : 'unknown',
        );
        return;
      }
      if (result.state === 'collector-stopped') {
        await this.fault(a, 'unknown');
        return;
      }
    }
    let info;
    try {
      info = await this.gateway.check(
        a,
        'check',
        a.runtime === 'kubernetes' && a.state === 'RUNNING',
      );
    } catch {
      if (a.guestId && a.state === 'RUNNING') {
        // 응답이 느린 실행기를 종료된 것으로 간주하면 마지막 변경을 잃는다.
        if (elapsed(a.systemCheckedAt) >= recoveryWindow) {
          await this.invalidate(a, '실행 환경에 연결하지 못했습니다.');
        }
        return;
      }
      if (
        lost ||
        (a.runtime === 'kubernetes' && elapsed(a.systemCheckedAt) >= 8000)
      ) {
        await this.fault(a, 'unknown');
        return;
      }
      const state = await this.runtime
        .describe(await this.store.task(a))
        .catch(() => null);
      if (state?.state === 'stopped')
        await this.fault(
          a,
          state.confirmedLimit ? 'confirmed-user-limit' : 'unknown',
        );
      return;
    }
    if (
      a.runtime === 'kubernetes' &&
      a.state === 'RUNNING' &&
      info.suspendedAt &&
      info.collector
    ) {
      const since = new Date(
        Math.max(
          a.startedAt?.getTime() ?? 0,
          Math.min(info.suspendedAt, Date.now()),
        ),
      );
      if (elapsed(since) >= 5 * minute) {
        await this.invalidate(
          a,
          '5분 안에 복구하지 못했습니다. 다시 응시할 수 있습니다.',
        );
        return;
      }
      const deadlineAt = resumedDeadline({
        ...a,
        pausedAt: a.pausedAt ?? since,
      });
      await this.gateway.command(a, 'resume', {
        deadlineAt: deadlineAt?.toISOString(),
      });
      await this.store.update(a, {
        deadlineAt,
        pausedAt: null,
        notice: null,
        systemCheckedAt: new Date(),
        disconnectedAt:
          a.disconnectedAt && !a.guestId
            ? new Date(a.disconnectedAt.getTime() + elapsed(since))
            : a.disconnectedAt,
      });
      return;
    }
    if (!info.collector) {
      await this.gateway.command(a, 'pause').catch(() => undefined);
      const paused = await this.store.update(a, {
        pausedAt: a.pausedAt ?? new Date(),
        notice: '수집 프로그램을 다시 연결합니다.',
      });
      try {
        await this.gateway.command(paused, 'restart-collector');
        const probe = await this.gateway.check(paused, 'probe');
        if (!probe.collector) throw new Error('collector');
      } catch {
        await this.fault(paused, 'unknown');
      }
      return;
    }
    if (a.state === 'READY') {
      if (a.pausedAt && !a.startedAt) {
        await this.gateway.command(a, 'resume', { preparation: true });
        await this.store.update(a, { pausedAt: null, notice: null });
        return;
      }
      if (a.loginReady !== info.loginReady)
        await this.store.update(a, { loginReady: info.loginReady });
      return;
    }
    const now = new Date();
    const fields: Partial<Attempt> = {
      systemCheckedAt: now,
      loginReady: info.loginReady,
      disconnectedAt: info.connected ? null : (a.disconnectedAt ?? now),
    };
    if (
      !info.connected &&
      elapsed(a.disconnectedAt) >= disconnectWindow &&
      (!a.pausedAt || a.guestId)
    ) {
      if (a.guestId) return this.submissions.saveForReturn(a);
      await this.submissions.automatic(a);
      return;
    }
    if (a.guestId && a.state === 'RUNNING') {
      const last = a.lastActivityAt ?? a.startedAt;
      // busy에는 승인 대기도 포함된다. 조회 시각이 아니라 Pi에서 실제로 진행한 시각만 쓴다.
      const activity = Math.max(
        info.aiCompletedAt ?? 0,
        info.aiBusy && elapsed(last) >= minute ? (info.aiProgressAt ?? 0) : 0,
      );
      if (activity > (last?.getTime() ?? 0) && activity <= now.getTime()) {
        fields.lastActivityAt = new Date(activity);
      } else if (
        info.connected &&
        !a.pausedAt &&
        !info.aiBusy &&
        elapsed(last) >= trialIdleWindow
      ) {
        await this.submissions.saveForReturn(a);
        return;
      }
    }
    if (a.pausedAt && elapsed(a.pausedAt) >= 5 * minute) {
      await this.invalidate(
        a,
        '저장 장치를 5분 안에 복구하지 못했습니다. 다시 응시할 수 있습니다.',
      );
      return;
    }
    if (
      a.backupErrorAt &&
      elapsed(a.backupErrorAt) >= (a.runtime === 'kubernetes' ? 0 : 3 * minute)
    ) {
      if (!a.pausedAt) await this.gateway.command(a, 'pause');
      fields.pausedAt = a.pausedAt ?? new Date();
      fields.notice =
        '백업 오류로 풀이 시간을 멈췄습니다. 저장되면 자동으로 재개합니다.';
    } else if (!a.backupErrorAt && a.pausedAt && !a.faultAt) {
      fields.deadlineAt = resumedDeadline(a);
      await this.gateway.command(a, 'resume', {
        deadlineAt: fields.deadlineAt?.toISOString(),
      });
      fields.pausedAt = null;
      fields.notice = null;
    } else if (elapsed(a.backupErrorAt) >= minute)
      fields.notice = '백업이 지연되고 있습니다. 30초마다 다시 시도합니다.';
    else if (!a.backupErrorAt && a.notice?.startsWith('백업이'))
      fields.notice = null;
    await this.store.update(a, fields);
    if (a.lastCheckpoint && Date.now() % 60000 < 5000) {
      await this.files
        .collect(a)
        .catch(() => this.logger.warn('백업 정리 재시도 ' + a.id));
    }
  }
}
