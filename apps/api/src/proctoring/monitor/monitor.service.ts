import { Inject, Injectable } from '@nestjs/common';
import {
  type ComputerChannel,
  computerChannelSchema,
  type MonitoredAttempt,
  type MonitoredState,
} from '@project-c/contracts';
import {
  type Database,
  proctoringEvents,
  proctoringPhones,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import { and, desc, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import { isInProgress } from '../attempts.js';
import type { UnjudgedFlag } from '../flags/find-flags.js';
import { groupBySession } from '../flags/group-by-session.js';
import { isPhoneActive, toPhoneStatus } from '../phone.service.js';
import { ProctoringService } from '../proctoring.service.js';
import { isNotExpired } from '../session-state.js';
import { findIssues } from './find-issues.js';

/** 한 번에 장면을 계산할 감독 수. 계산하는 사이에 영상을 받는 요청도 처리할 수 있게 나눈다. */
const SESSION_BATCH_SIZE = 20;

@Injectable()
export class MonitorService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly proctoring: ProctoringService,
  ) {}

  /** 같은 초대로 여러 번 응시했으면 마지막으로 시작한 것을, 시작한 것이 없으면 마지막으로 준비한 것을 돌려준다. */
  async findAttempts(
    inviteTokens: readonly string[],
  ): Promise<MonitoredAttempt[]> {
    const sessions = await this.db
      .selectDistinctOn([proctoringSessions.inviteToken], {
        id: proctoringSessions.id,
        inviteToken: proctoringSessions.inviteToken,
        startedAt: proctoringSessions.startedAt,
        endedAt: proctoringSessions.endedAt,
      })
      .from(proctoringSessions)
      .where(
        and(
          inArray(proctoringSessions.inviteToken, [...inviteTokens]),
          isNotExpired,
        ),
      )
      .orderBy(
        proctoringSessions.inviteToken,
        sql`${proctoringSessions.startedAt} desc nulls last`,
        desc(proctoringSessions.createdAt),
      );
    const startedIds = sessions.flatMap(({ id, startedAt }) =>
      startedAt ? [id] : [],
    );
    const [ongoing, flagsById] = await Promise.all([
      this.findOngoing(startedIds),
      this.findFlags(startedIds),
    ]);
    const now = new Date();
    return sessions.flatMap(({ id, inviteToken, startedAt, endedAt }) => {
      if (inviteToken === null) {
        return [];
      }
      const facts = ongoing.get(id);
      const flags = flagsById.get(id) ?? [];
      const lastFlag = flags.at(-1);
      return {
        inviteToken,
        state: getState({ startedAt, endedAt, isOngoing: !!facts }),
        startedAt: startedAt?.toISOString() ?? null,
        endedAt: endedAt?.toISOString() ?? null,
        issues:
          startedAt && facts ? findIssues({ startedAt, ...facts }, now) : [],
        flagCount: flags.length,
        lastFlag: lastFlag
          ? {
              type: lastFlag.type,
              startedAt: lastFlag.startedAt,
              endedAt: lastFlag.endedAt,
            }
          : null,
      };
    });
  }

  /** 응시 중인 감독만 지금의 상태를 읽는다. */
  private async findOngoing(
    sessionIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, Omit<Parameters<typeof findIssues>[0], 'startedAt'>>
  > {
    const rows = await this.db
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(
        and(inArray(proctoringSessions.id, [...sessionIds]), isInProgress),
      );
    const ids = rows.map(({ id }) => id);
    const [segments, phones, events] = await Promise.all([
      this.db
        .selectDistinctOn(
          [proctoringSegments.sessionId, proctoringSegments.channel],
          {
            sessionId: proctoringSegments.sessionId,
            channel: proctoringSegments.channel,
            uploadedAt: proctoringSegments.uploadedAt,
            faceCounts: proctoringSegments.faceCounts,
          },
        )
        .from(proctoringSegments)
        .where(
          and(
            inArray(proctoringSegments.sessionId, ids),
            inArray(proctoringSegments.channel, computerChannelSchema.options),
            isNotNull(proctoringSegments.uploadedAt),
          ),
        )
        .orderBy(
          proctoringSegments.sessionId,
          proctoringSegments.channel,
          desc(proctoringSegments.startedAt),
        ),
      this.db
        .select({
          sessionId: proctoringPhones.sessionId,
          isActive: isPhoneActive,
          seenAt: proctoringPhones.seenAt,
        })
        .from(proctoringPhones)
        .where(
          and(
            inArray(proctoringPhones.sessionId, ids),
            isNull(proctoringPhones.replacedAt),
          ),
        ),
      this.db
        .select({
          sessionId: proctoringEvents.sessionId,
          type: proctoringEvents.type,
          startedAt: proctoringEvents.startedAt,
        })
        .from(proctoringEvents)
        .where(
          and(
            inArray(proctoringEvents.sessionId, ids),
            isNull(proctoringEvents.endedAt),
          ),
        ),
    ]);
    const segmentsById = groupBySession(segments);
    const phonesById = new Map(phones.map((phone) => [phone.sessionId, phone]));
    const eventsById = groupBySession(events);
    return new Map(
      ids.map((id) => {
        const phone = phonesById.get(id);
        return [
          id,
          {
            latestSegments: (segmentsById.get(id) ?? []).flatMap(
              ({ channel, uploadedAt, faceCounts }) =>
                uploadedAt && isComputerChannel(channel)
                  ? [{ channel, uploadedAt, faceCounts }]
                  : [],
            ),
            phone: phone ? toPhoneStatus(phone) : 'unpaired',
            openEvents: eventsById.get(id) ?? [],
          },
        ];
      }),
    );
  }

  private async findFlags(
    sessionIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnjudgedFlag[]>> {
    const flagsById = new Map<string, readonly UnjudgedFlag[]>();
    for (let i = 0; i < sessionIds.length; i += SESSION_BATCH_SIZE) {
      const batch = await this.proctoring.findFlagsBySession(
        sessionIds.slice(i, i + SESSION_BATCH_SIZE),
      );
      batch.forEach((flags, id) => flagsById.set(id, flags));
    }
    return flagsById;
  }
}

function getState({
  startedAt,
  endedAt,
  isOngoing,
}: {
  readonly startedAt: Date | null;
  readonly endedAt: Date | null;
  readonly isOngoing: boolean;
}): MonitoredState {
  if (!startedAt) {
    return 'preparing';
  }
  if (endedAt) {
    return 'ended';
  }
  return isOngoing ? 'in-progress' : 'left';
}

function isComputerChannel(channel: string): channel is ComputerChannel {
  return computerChannelSchema.safeParse(channel).success;
}
