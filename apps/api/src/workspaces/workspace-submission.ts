import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { GatewayLink } from './gateway-link.js';
import { enabled } from './workspace-evidence.js';
import { WorkspaceEvents } from './workspace-events.js';
import {
  type Attempt,
  elapsed,
  isBrowserAssessment,
  minute,
  resumedDeadline,
} from './workspace-policy.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore, ownerOf } from './workspace-store.js';

const flush = z.object({ complete: z.boolean() });
const saved = z.object({
  valid: z.boolean(),
  savedAt: z.iso.datetime().optional(),
});

function trialExpiry(a: Attempt, since: Date): Date {
  return new Date(since.getTime() + a.retentionHours * 60 * minute);
}

@Injectable()
export class WorkspaceSubmission {
  private readonly logger = new Logger(WorkspaceSubmission.name);
  constructor(
    private readonly store: WorkspaceStore,
    private readonly files: WorkspaceStorage,
    private readonly events: WorkspaceEvents,
    private readonly gateway: GatewayLink,
  ) {}

  async saveForReturn(a: Attempt): Promise<void> {
    await this.store.update(a, {
      state: 'SAVING',
      faultAt: null,
      notice: '작업 파일과 대화를 저장하고 있습니다.',
    });
  }

  async automatic(a: Attempt): Promise<void> {
    await this.store.update(a, {
      state: 'SUBMITTING',
      trialExpiresAt: null,
      submissionId: a.submissionId ?? randomUUID(),
      submittingAt: new Date(),
      notice: '풀이가 끝나 자동 제출하고 있습니다.',
    });
  }
  async finish(a: Attempt): Promise<void> {
    const attached = !!a.taskId;
    const frozen =
      attached &&
      (await this.gateway
        // 실행기가 잠시 나가는 것과 구분해 제출할 파일을 main에 맞춘다.
        .command(a, 'freeze', { manual: false, submit: true })
        .then(
          () => true,
          () => false,
        ));
    // 마지막 저장의 재검사에서 발생한 Diff까지 묶은 뒤 수집 완료를 판단한다.
    const files = frozen
      ? await this.gateway.call(a, 'save', saved, {}, 65000).catch(() => null)
      : null;
    const logs = frozen
      ? await this.gateway.call(a, 'flush', flush, {}, 10000).catch(() => null)
      : null;
    const current = await this.store.owned(ownerOf(a), a.id);
    if (
      current.lease !== a.lease ||
      current.state !== 'SUBMITTING' ||
      current.taskId !== a.taskId ||
      current.generation !== a.generation
    )
      return;
    const gaps = await this.events.gaps(current);
    const waiting = elapsed(a.submittingAt) < minute;
    const missing = !!gaps.length || (attached && !logs?.complete);
    // 웹 평가는 마지막으로 저장한 답안이 정본이다. 실행기의 저장 응답을 기다리지 않는다.
    const needsFallback = !isBrowserAssessment(current) && !files?.valid;
    if (waiting && (missing || (attached && needsFallback))) {
      await this.store.update(current, {
        notice: '제출 파일 또는 행동 기록을 다시 저장하고 있습니다.',
      });
      return;
    }
    const copy = needsFallback ? current.lastValid : current.lastCheckpoint;
    if (!copy) {
      // 원본을 확보하지 못했다면 빈 제출본을 만들거나 유일한 작업 공간을 버리지 않는다.
      this.logger.error('유효한 제출용 사본 없음 ' + a.id);
      await this.store.update(current, {
        notice: '제출 가능한 사본을 찾고 있습니다. 운영자 확인이 필요합니다.',
      });
      return;
    }
    let ref: string;
    let fallbackAt = needsFallback ? current.lastValidAt : null;
    try {
      ref = await this.files.finalize(current, copy);
    } catch {
      if (!waiting) this.logger.error('제출 검증 실패 ' + a.id);
      if (
        waiting ||
        !current.previousCheckpoint ||
        current.previousCheckpoint === copy
      ) {
        await this.store.update(current, {
          notice: '제출 파일을 다시 검증하고 있습니다.',
        });
        return;
      }
      const prior = await this.files.manifest(current.previousCheckpoint);
      if (prior.files.reduce((s, f) => s + f.size, 0) > a.submissionLimit)
        return;
      ref = await this.files.finalize(current, current.previousCheckpoint);
      fallbackAt = await this.files.savedAt(current.previousCheckpoint);
    }
    const endedAt = new Date();
    if (enabled(current)) {
      await this.events.writeIndex(
        { ...current, endedAt, submissionRef: ref, fallbackAt },
        missing,
      );
    }
    await this.store.update(current, {
      state: 'SUBMITTED',
      endedAt,
      submissionRef: ref,
      ...(a.guestId ? { trialExpiresAt: trialExpiry(a, endedAt) } : {}),
      reviewSeenAt:
        !a.guestId &&
        a.runtime === 'kubernetes' &&
        !isBrowserAssessment(current) &&
        process.env.WORKSPACE_REQUIRE_FOLLOWUP === 'true'
          ? new Date()
          : null,
      logsIncomplete: current.logsIncomplete || missing,
      fallbackAt,
      notice: fallbackAt
        ? '마지막으로 확인된 사본을 제출했습니다.'
        : '제출 파일 저장을 확인했습니다.',
    });
  }

  async restore(a: Attempt): Promise<void> {
    // EKS 중계 서버에는 S3 권한이 없다. 새 환경을 여는 작업자가 대화도 함께 복원한다.
    const history = a.guestId ? await this.events.resumable(a) : undefined;
    await this.gateway.command(
      a,
      'restore',
      history ? { history: history.lines, sessions: history.sessions } : {},
      65000,
    );
  }

  async away(a: Attempt, notice: string): Promise<void> {
    await this.store.update(a, {
      state: 'AWAY',
      loginReady: false,
      ...(a.guestId
        ? {
            deadlineAt: resumedDeadline(a),
            pausedAt: null,
            faultAt: null,
            trialExpiresAt: a.trialExpiresAt ?? trialExpiry(a, new Date()),
          }
        : {}),
      notice,
    });
  }

  async park(a: Attempt): Promise<void> {
    try {
      await this.gateway.command(a, 'freeze', { manual: false });
      const receipt = await this.gateway.call(a, 'save', saved, {}, 65000);
      const log = await this.gateway.call(a, 'flush', flush, {}, 10000);
      const fresh = await this.store.owned(ownerOf(a), a.id);
      if (
        fresh.state !== 'SAVING' ||
        fresh.lease !== a.lease ||
        fresh.generation !== a.generation ||
        fresh.taskId !== a.taskId
      ) {
        return;
      }
      // 내용이 같으면 키도 같다. 이번 저장 영수증의 시각까지 대조한다.
      if (
        a.guestId &&
        (!receipt.valid ||
          !receipt.savedAt ||
          !fresh.lastCheckpoint ||
          fresh.lastCheckpoint !== fresh.lastValid ||
          receipt.savedAt !== fresh.lastValidAt?.toISOString() ||
          !log.complete ||
          (await this.events.gaps(fresh)).length)
      ) {
        throw new Error('체험 저장 미확인');
      }
      if (!log.complete || !fresh.lastCheckpoint) return;
      await this.away(
        fresh,
        a.guestId
          ? '파일과 대화를 보관했습니다. 같은 브라우저에서 이어 풀 수 있습니다.'
          : '파일과 대화를 보관했습니다. 풀이 시간은 계속 흐릅니다.',
      );
    } catch (error) {
      if (!a.guestId) throw error;
      this.logger.error('체험 저장 실패 ' + a.id);
      await this.store.update(a, {
        notice:
          '저장을 확인하지 못해 다시 시도하고 있습니다. 작업 환경은 유지됩니다.',
      });
    }
  }
}
