import { Inject, Injectable } from '@nestjs/common';
import {
  lastFlagSchema,
  type MonitoredAttempt,
  type MonitoredState,
  type ProctoringEventType,
  unjudgedScenesSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringEvents,
  proctoringPhones,
  proctoringSessions,
  proctoringStatuses,
} from '@project-c/database';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import { ABANDONED_AFTER_MINUTES } from '../attempts.js';
import { isPhoneActive, toPhoneStatus } from '../phone.service.js';
import { areFilesClosed } from '../session-files.js';
import { isNotExpired } from '../session-state.js';
import { findIssues } from './find-issues.js';

export interface MonitorReading {
  readonly attempts: readonly MonitoredAttempt[];
  /** 의심 장면의 요약이 저장한 사실보다 오래된 감독 */
  readonly outdatedIds: readonly string[];
  readonly sessionIdsByToken: ReadonlyMap<string, string>;
  readonly serverTime: string;
}

@Injectable()
export class MonitorReader {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * 응시자마다 한 줄씩만 읽는다. 영상 조각은 훑지 않는다.
   * 같은 초대로 여러 번 응시했으면 마지막으로 시작한 것을, 시작한 것이 없으면 마지막으로 준비한 것을 돌려준다.
   */
  async read(inviteTokens: readonly string[]): Promise<MonitorReading> {
    const rows = await this.db
      .selectDistinctOn([proctoringSessions.inviteToken], {
        id: proctoringSessions.id,
        inviteToken: proctoringSessions.inviteToken,
        startedAt: proctoringSessions.startedAt,
        endedAt: proctoringSessions.endedAt,
        areFilesClosed,
        status: proctoringStatuses,
        phoneId: proctoringPhones.id,
        phoneSeenAt: proctoringPhones.seenAt,
        isPhoneActive,
        windowLeftAt: this.findOpenEvent('window-left'),
        monitorAddedAt: this.findOpenEvent('monitor-added'),
        // 서버마다 시계가 다를 수 있어 DB의 시각으로 잰다.
        now: sql<string>`now()`,
      })
      .from(proctoringSessions)
      .leftJoin(
        proctoringStatuses,
        eq(proctoringStatuses.sessionId, proctoringSessions.id),
      )
      .leftJoin(
        proctoringPhones,
        and(
          eq(proctoringPhones.sessionId, proctoringSessions.id),
          isNull(proctoringPhones.replacedAt),
        ),
      )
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
    const now = rows[0] ? new Date(rows[0].now) : new Date();
    return {
      attempts: rows.map((row) => toAttempt(row, now)),
      outdatedIds: rows
        .filter(
          ({ startedAt, status }) =>
            startedAt &&
            (!status ||
              status.factsVersion !== status.flagsVersion ||
              status.unjudgedScenes === null),
        )
        .map(({ id }) => id),
      sessionIdsByToken: new Map(
        rows.map(({ id, inviteToken }) => [inviteToken ?? '', id]),
      ),
      serverTime: now.toISOString(),
    };
  }

  private findOpenEvent(type: ProctoringEventType) {
    return sql<
      string | null
    >`(select min(${proctoringEvents.startedAt}) from ${proctoringEvents}
      where ${proctoringEvents.sessionId} = ${proctoringSessions.id}
        and ${proctoringEvents.type} = ${type} and ${proctoringEvents.endedAt} is null)`;
  }
}

interface AttemptRow {
  readonly inviteToken: string | null;
  readonly startedAt: Date | null;
  readonly endedAt: Date | null;
  readonly areFilesClosed: boolean;
  readonly status: typeof proctoringStatuses.$inferSelect | null;
  readonly phoneId: number | null;
  readonly phoneSeenAt: Date | null;
  readonly isPhoneActive: boolean;
  readonly windowLeftAt: string | null;
  readonly monitorAddedAt: string | null;
}

function toAttempt(row: AttemptRow, now: Date): MonitoredAttempt {
  const { startedAt, endedAt, status, phoneSeenAt } = row;
  const state = getState(row, now);
  return {
    inviteToken: row.inviteToken ?? '',
    state,
    startedAt: startedAt?.toISOString() ?? null,
    endedAt: endedAt?.toISOString() ?? null,
    issues:
      startedAt && state === 'in-progress'
        ? findIssues(
            {
              computerSeenAt: status?.computerSeenAt ?? startedAt,
              recordingStoppedAt: status?.recordingStoppedAt ?? null,
              faceAwayAt: status?.faceAwayAt ?? null,
              phone:
                row.phoneId === null
                  ? 'unpaired'
                  : toPhoneStatus({
                      isActive: row.isPhoneActive,
                      seenAt: phoneSeenAt,
                    }),
              phoneSeenAt,
              windowLeftAt: toDate(row.windowLeftAt),
              monitorAddedAt: toDate(row.monitorAddedAt),
            },
            now,
          )
        : [],
    flagCount: status?.flagCount ?? 0,
    // 영상을 볼 수 없으면 판단할 수도 없으므로 확인할 것으로 남기지 않는다.
    unjudgedScenes: row.areFilesClosed
      ? []
      : unjudgedScenesSchema.array().parse(status?.unjudgedScenes ?? []),
    areFilesClosed: row.areFilesClosed,
    lastFlag: lastFlagSchema.nullable().parse(status?.lastFlag ?? null),
  };
}

function getState(
  { startedAt, endedAt, status, phoneSeenAt }: AttemptRow,
  now: Date,
): MonitoredState {
  if (!startedAt) {
    return 'preparing';
  }
  if (endedAt) {
    return 'ended';
  }
  const lastSeenMs = Math.max(
    +startedAt,
    +(status?.computerSeenAt ?? 0),
    +(phoneSeenAt ?? 0),
  );
  return +now - lastSeenMs > ABANDONED_AFTER_MINUTES * 60_000
    ? 'left'
    : 'in-progress';
}

function toDate(value: string | null): Date | null {
  return value === null ? null : new Date(value);
}
