import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type FalsePositiveRate,
  type FlagVerdict,
  type ProctoringEvent,
  type ProctoringFlag,
  proctoringFlagTypeSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringEvents,
  proctoringSessions,
  proctoringVerdicts,
} from '@project-c/database';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import { ProctoringService } from '../proctoring.service.js';
import { ReviewerAccess } from '../reviewer/reviewer-access.js';
import { lockOpenFiles } from '../session-files.js';
import { StatusService } from '../status/status.service.js';
import { groupBySession } from './group-by-session.js';
import { addVerdicts, replaceVerdict } from './match-verdicts.js';

/** 한 번에 장면을 계산할 감독 수. 오래 쌓인 기록을 한꺼번에 메모리에 올리지 않는다. */
const SESSION_BATCH_SIZE = 20;

/** 브라우저가 알린 사건을 받고, 의심 장면에 대한 담당자의 판단을 저장한다. */
@Injectable()
export class FlagsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly proctoring: ProctoringService,
    private readonly status: StatusService,
    private readonly reviewers: ReviewerAccess,
  ) {}

  /**
   * 사건은 시작할 때와 끝날 때 같은 ID로 두 번 온다. 순서가 바뀌거나 여러 번 와도 끝난 시각을 잃지 않는다.
   * 끊긴 동안의 사건은 감독이 끝난 뒤에 올 수 있다.
   */
  async saveEvent(sessionId: string, event: ProctoringEvent): Promise<void> {
    const session = await this.proctoring.findSession(sessionId);
    if (session.mode === 'practice') {
      throw new GoneException('연습은 기록하지 않습니다.');
    }
    if (session.startedAt === null) {
      throw new ConflictException('시작하지 않은 감독입니다.');
    }
    const startedAt = new Date(event.startedAt);
    if (session.endedAt !== null && startedAt >= session.endedAt) {
      throw new GoneException('감독이 끝난 뒤에 생긴 사건입니다.');
    }
    const endedAt = event.endedAt === null ? null : new Date(event.endedAt);
    await this.db
      .insert(proctoringEvents)
      .values({ id: event.id, sessionId, type: event.type, startedAt, endedAt })
      .onConflictDoUpdate({
        target: proctoringEvents.id,
        set: { endedAt: sql`excluded.ended_at` },
        // 다른 감독이나 다른 사건을 바꾸지 못하게 한다.
        setWhere: and(
          eq(proctoringEvents.sessionId, sessionId),
          eq(proctoringEvents.type, event.type),
          eq(proctoringEvents.startedAt, startedAt),
          isNull(proctoringEvents.endedAt),
        ),
      });
    await this.status.markFactsChanged(sessionId);
  }

  /**
   * 늦게 온 영상으로 장면이 바뀌었으면 404로 알려 다시 읽게 한다.
   * 영상을 폐기했으면 보고 판단할 수 없으므로 410으로 거절한다.
   */
  async setVerdict(
    sessionId: string,
    flagKey: string,
    verdict: FlagVerdict,
  ): Promise<void> {
    const { mode } = await this.proctoring.findSession(sessionId);
    if (mode === 'practice') {
      throw new ForbiddenException('연습 기록은 판단하지 않습니다.');
    }
    const flagsById = await this.proctoring.findFlagsBySession([sessionId]);
    const flags = flagsById.get(sessionId) ?? [];
    const flag = flags.find(({ key }) => key === flagKey);
    if (!flag) {
      throw new NotFoundException('지금은 없는 장면입니다.');
    }
    await this.db.transaction(async (tx) => {
      await lockOpenFiles(tx, sessionId);
      const stored = await tx
        .select({
          flagKey: proctoringVerdicts.flagKey,
          verdict: proctoringVerdicts.verdict,
        })
        .from(proctoringVerdicts)
        .where(eq(proctoringVerdicts.sessionId, sessionId));
      // 이어받은 옛 판단이 남아 있으면 방금 고른 것을 다시 덮는다.
      const { removedKeys, saved } = replaceVerdict(
        flag,
        verdict,
        flags,
        stored,
      );
      await tx
        .delete(proctoringVerdicts)
        .where(
          and(
            eq(proctoringVerdicts.sessionId, sessionId),
            inArray(proctoringVerdicts.flagKey, removedKeys),
          ),
        );
      await tx
        .insert(proctoringVerdicts)
        .values(saved.map((judged) => ({ sessionId, ...judged })))
        .onConflictDoUpdate({
          target: [proctoringVerdicts.sessionId, proctoringVerdicts.flagKey],
          set: { verdict: sql`excluded.verdict`, updatedAt: sql`now()` },
        });
    });
    // 현황판의 확인할 장면에서 방금 판단한 것이 빠지게 한다.
    await this.status.markFactsChanged(sessionId);
  }

  /**
   * 지금 기준으로도 장면인 것만 센다. 기준을 바꾸거나 늦게 온 영상으로 사라진 장면의 판단은 빼야
   * 지금 기준의 오탐률이 나온다.
   */
  async findFalsePositiveRates(userId: string): Promise<FalsePositiveRate[]> {
    const verdicts = await this.db
      .select({
        sessionId: proctoringVerdicts.sessionId,
        flagKey: proctoringVerdicts.flagKey,
        verdict: proctoringVerdicts.verdict,
      })
      .from(proctoringVerdicts)
      .innerJoin(
        proctoringSessions,
        eq(proctoringSessions.id, proctoringVerdicts.sessionId),
      )
      .where(this.reviewers.isReviewedBy(userId));
    const verdictsById = groupBySession(verdicts);
    const sessionIds = [...verdictsById.keys()];
    const flagged: ProctoringFlag[] = [];
    for (let i = 0; i < sessionIds.length; i += SESSION_BATCH_SIZE) {
      const flagsById = await this.proctoring.findFlagsBySession(
        sessionIds.slice(i, i + SESSION_BATCH_SIZE),
      );
      for (const [sessionId, flags] of flagsById) {
        flagged.push(...addVerdicts(flags, verdictsById.get(sessionId) ?? []));
      }
    }
    return countFalsePositives(flagged);
  }
}

function countFalsePositives(
  flags: readonly ProctoringFlag[],
): FalsePositiveRate[] {
  return proctoringFlagTypeSchema.options.map((type) => {
    const judged = flags.filter(
      (flag) => flag.type === type && flag.verdict !== null,
    );
    const okCount = judged.filter(({ verdict }) => verdict === 'ok').length;
    return {
      type,
      judgedCount: judged.length,
      okCount,
      rate: judged.length === 0 ? null : okCount / judged.length,
    };
  });
}
