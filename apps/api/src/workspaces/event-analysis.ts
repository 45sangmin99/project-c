import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  writtenInput,
  type WrittenInput,
  type WrittenQuestion,
  type WrittenResult,
} from '@project-c/contracts';
import { workspaces as w } from '@project-c/database';
import { and, eq, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { attemptMaterial } from '../catalog/practice-materials.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import { WorkspaceConfig } from './workspace-config.js';
import { fail, required } from './workspace-policy.js';
import { liveTrial, ownedBy, WorkspaceStore } from './workspace-store.js';
import { writtenAnswer } from './written-review.js';

type Guest = { guestId: string };
const job = z.object({ input: writtenInput, expiresAt: z.iso.datetime() });
// 작업자 중단에 따른 자동 재실행만 제한한다. 사용자가 다시 요청할 수 있다.
const MAX_JOB_ATTEMPTS = 3;
// 반환된 시각을 쓰기 권한으로도 쓰므로 JS Date와 같은 정밀도로 저장한다.
const lease = sql`date_trunc('milliseconds', clock_timestamp()) + interval '2 minutes'`;
const available = or(
  isNull(w.analysisLeaseUntil),
  lte(w.analysisLeaseUntil, sql`clock_timestamp()`),
);

@Injectable()
export class EventAnalysis
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(EventAnalysis.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly config: WorkspaceConfig,
    private readonly store: WorkspaceStore,
    private readonly analysis: WorkspaceAnalysisService,
  ) {}

  onApplicationBootstrap(): void {
    // 실행기 작업자와 중계 서버에는 모델 키가 없다. 행사 종료 후에도 접수한 평가는 처리한다.
    if (
      !this.config.enabled ||
      !['api', 'combined'].includes(this.config.role)
    ) {
      return;
    }
    this.timer = setInterval(() => {
      void this.tick().catch(() =>
        this.logger.error('체험 분석 작업 처리 실패'),
      );
    }, 3000);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  async written(
    owner: Guest,
    id: string,
    input?: WrittenInput,
  ): Promise<WrittenResult> {
    const a = await this.analysis.submittedForReview(owner, id);
    if (a.trialReviewedAt) return this.analysis.written(owner, id);
    const material = await attemptMaterial(this.store.db, a);
    const result = {
      state: 'written' as const,
      materialNumber: material?.number,
    };
    if (!input || (a.analysisInput && !a.analysisError)) {
      return a.analysisInput
        ? { ...result, input: job.parse(a.analysisInput).input }
        : result;
    }
    writtenAnswer(material, input);
    const [accepted] = await this.store.db
      .update(w)
      .set({
        analysisInput: {
          input,
          expiresAt: required(a.trialExpiresAt).toISOString(),
        },
        analysisError: null,
        analysisRemaining: MAX_JOB_ATTEMPTS,
        trialExpiresAt: null,
      })
      .where(
        and(
          eq(w.id, id),
          ownedBy(owner),
          liveTrial(),
          eq(w.state, 'SUBMITTED'),
          isNull(w.trialReviewedAt),
          isNotNull(w.trialExpiresAt),
          eq(w.analysisRemaining, a.analysisRemaining),
        ),
      )
      .returning({ id: w.id });
    // 동시 요청은 먼저 저장한 답안이나 이미 완료한 평가를 그대로 받는다.
    return accepted ? { ...result, input } : this.written(owner, id);
  }

  async chat(owner: Guest, id: string, input: WrittenQuestion) {
    const [claimed] = await this.store.db
      .update(w)
      .set({ analysisLeaseUntil: lease })
      .where(
        and(
          eq(w.id, id),
          ownedBy(owner),
          liveTrial(),
          eq(w.state, 'SUBMITTED'),
          isNotNull(w.trialReviewedAt),
          available,
        ),
      )
      .returning({ until: w.analysisLeaseUntil });
    if (!claimed) {
      const a = await this.analysis.submittedForReview(owner, id);
      if (!a.trialReviewedAt) fail('PENDING', '평가를 마친 뒤 질문해 주세요.');
      fail('BUSY', '진행 중인 답변을 기다려 주세요.', 429);
    }
    const until = required(claimed.until);
    let reply, released;
    try {
      reply = await this.analysis.writtenChat(owner, id, input, until);
    } finally {
      [released] = await this.store.db
        .update(w)
        .set({ analysisLeaseUntil: null })
        .where(
          and(eq(w.id, id), ownedBy(owner), eq(w.analysisLeaseUntil, until)),
        )
        .returning({ live: sql<boolean>`${liveTrial()}` });
    }
    if (!released?.live) fail('FORBIDDEN', '열 수 없는 응시입니다.', 403);
    return reply;
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = this.processNext();
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }

  private async processNext(): Promise<void> {
    const db = this.store.db;
    const claimed = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: w.id,
          guestId: w.guestId,
          remaining: w.analysisRemaining,
        })
        .from(w)
        .where(
          and(
            eq(w.runtime, this.config.runtime),
            this.config.runtime === 'kubernetes'
              ? eq(w.runtimeId, this.config.runtimeId)
              : undefined,
            eq(w.state, 'SUBMITTED'),
            isNotNull(w.guestId),
            isNull(w.trialRevokedAt),
            isNull(w.trialExpiresAt),
            isNull(w.trialReviewedAt),
            isNotNull(w.analysisInput),
            isNull(w.analysisError),
            available,
          ),
        )
        .orderBy(w.queueOrder)
        .limit(1)
        .for('update', { skipLocked: true });
      if (!row) return;
      const owner = { guestId: required(row.guestId) };
      // 호출 전 차감한다. 프로세스가 응답을 잃어도 이 한도를 넘어 재호출하지 않는다.
      const [claim] = await tx
        .update(w)
        .set({
          analysisLeaseUntil: lease,
          analysisRemaining: Math.max(0, row.remaining - 1),
        })
        .where(and(eq(w.id, row.id), ownedBy(owner)))
        .returning({ until: w.analysisLeaseUntil, data: w.analysisInput });
      return {
        id: row.id,
        remaining: row.remaining,
        owner,
        until: required(claim.until),
        data: claim.data,
      };
    });
    if (!claimed) return;
    const { id, owner, until, remaining, data } = claimed;
    const parsed = job.safeParse(data);
    if (remaining && parsed.success) {
      try {
        await this.analysis.written(owner, id, parsed.data.input, until);
        return;
      } catch {
        // 외부 오류 본문과 답안은 로그나 상태 응답에 싣지 않는다.
        this.logger.warn('체험 분석 실패 ' + id);
      }
    }
    // 접수 직후 기한이 지난 경우에도 재시도할 시간을 주되 조회로 기한을 연장하지 않는다.
    await db
      .update(w)
      .set({
        analysisLeaseUntil: null,
        analysisError: '평가를 끝내지 못했어요. 다시 시도해 주세요.',
        ...(parsed.success ? {} : { analysisInput: null }),
        trialExpiresAt: sql`greatest(${parsed.data?.expiresAt ?? null}::timestamptz, now() + interval '10 minutes')`,
      })
      .where(
        and(
          eq(w.id, id),
          ownedBy(owner),
          eq(w.analysisLeaseUntil, until),
          isNull(w.trialReviewedAt),
        ),
      );
  }
}
