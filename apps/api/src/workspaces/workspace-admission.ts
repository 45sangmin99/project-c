import {
  workspaceRuntimeControls as control,
  workspaces as w,
  workspaceTasks as tasks,
} from '@project-c/database';
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import type { WorkspaceConfig } from './workspace-config.js';
import { fail, holdWindow } from './workspace-policy.js';
import type { Transaction } from './workspace-store.js';

// AWAY가 되어도 Kubernetes에서 실제 종료를 확인하기 전까지 자리를 차지한다.
const occupying = and(
  isNull(w.cleanedAt),
  ne(w.state, 'QUEUED'),
  or(isNull(w.guestId), ne(w.state, 'AWAY'), isNotNull(w.taskId)),
  sql`(${w.provider} is distinct from 'assessment' or ${w.taskId} is not null)`,
);

export async function admitTrial(
  tx: Transaction,
  config: WorkspaceConfig,
): Promise<void> {
  const max = Number(process.env.GUEST_TRIAL_MAX_CONCURRENT ?? 3);
  if (
    !Number.isSafeInteger(max) ||
    max <= 0 ||
    !config.maxActive ||
    (await admission(tx, config, true)) !== 'PREPARING'
  ) {
    fail(
      'CAPACITY',
      '지금은 체험할 자리가 없습니다. 잠시 후 다시 시도해 주세요.',
    );
  }
  const [row] = await tx
    .select({ total: count() })
    .from(w)
    .where(and(occupying, isNotNull(w.guestId)));
  if (row.total >= max)
    fail('CAPACITY', '체험 정원이 찼습니다. 잠시 후 다시 시도해 주세요.');
}

export async function admission(
  tx: Transaction,
  config: WorkspaceConfig,
  requesting: boolean,
): Promise<'PREPARING' | 'QUEUED'> {
  if (!config.maxActive) return 'PREPARING';
  // 신규 응시와 작업자의 승격은 같은 잠금에서 먼저 기다리던 사람부터 처리한다.
  await tx.execute(sql`select pg_advisory_xact_lock(1397770328, 1)`);
  if (config.runtime === 'kubernetes') {
    const [gate] = await tx
      .select()
      .from(control)
      .where(eq(control.runtimeId, config.runtimeId));
    if (gate?.drainOwner) {
      if (requesting)
        fail(
          'DRAINING',
          '개발 환경을 정리하는 동안 새 응시를 시작할 수 없습니다.',
          503,
        );
      return 'QUEUED';
    }
  }
  const [occupied] = await tx
    .select({ total: count() })
    .from(w)
    .where(occupying);
  const free = Math.max(0, config.maxActive - occupied.total);
  if (!config.maxWaiting) {
    if (!free)
      fail(
        'CAPACITY',
        '작업 공간이 모두 사용 중입니다. 잠시 후 다시 시도해 주세요.',
      );
    return 'PREPARING';
  }
  const waiting = await tx
    .select({ id: w.id })
    .from(w)
    .where(and(eq(w.state, 'QUEUED'), eq(w.runtimeId, config.runtimeId)))
    .orderBy(asc(w.queueOrder))
    .limit(config.maxWaiting + free)
    .for('update');
  const ids = waiting.slice(0, free).map((r) => r.id);
  if (ids.length) {
    await tx
      .update(w)
      .set({
        state: 'PREPARING',
        wakeAt: new Date(),
        notice: null,
        prepareUntil: sql`case when ${w.prepareUntil} is not null then now() + ${holdWindow} * interval '1 millisecond' end`,
      })
      .where(and(inArray(w.id, ids), eq(w.state, 'QUEUED')));
    await tx
      .update(tasks)
      .set({ createdAt: new Date() })
      .where(and(inArray(tasks.attemptId, ids), eq(tasks.generation, 1)));
  }
  if (ids.length < free) return 'PREPARING';
  if (requesting && waiting.length - ids.length >= config.maxWaiting)
    fail('CAPACITY', '대기열이 가득 찼습니다. 잠시 후 다시 시도해 주세요.');
  return 'QUEUED';
}
