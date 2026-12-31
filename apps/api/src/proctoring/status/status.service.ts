import { Inject, Injectable } from '@nestjs/common';
import type {
  ComputerHeartbeat,
  LastFlag,
  PhoneStatus,
  UnjudgedScenes,
} from '@project-c/contracts';
import {
  type Database,
  proctoringPhones,
  proctoringStatuses,
} from '@project-c/database';
import { and, eq, lte, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import { isPhoneActive, toPhoneStatus } from '../phone.service.js';

/** 응시마다 하나인 상태표를 읽고 고친다. 의심 장면은 FlagSummaryService가 계산한다. */
@Injectable()
export class StatusService {
  private onFactsChanged: ((sessionId: string) => void) | undefined;

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** 사실이 바뀐 응시를 다시 계산할 곳을 정한다. */
  subscribe(onFactsChanged: (sessionId: string) => void): void {
    this.onFactsChanged = onFactsChanged;
  }

  /**
   * 응시 중인 기업 시험만 적는다. 끝난 뒤에 늦게 온 소식은 버린다. 이어지는 일은 처음 시작한 시각을 지킨다.
   * 컴퓨터가 따로 묻지 않아도 되도록 휴대폰의 상태를 함께 돌려준다.
   */
  async recordHeartbeat(
    sessionId: string,
    { isRecording, isFaceAway }: ComputerHeartbeat,
  ): Promise<PhoneStatus> {
    const { rows } = await this.db.execute<{
      is_active: boolean;
      seen_at: string | null;
    }>(sql`
      with saved as (
        insert into proctoring_statuses as status
          (session_id, computer_seen_at, recording_stopped_at, face_away_at)
        select id, now(),
          case when ${isRecording}::boolean then null else now() end,
          case when ${isFaceAway}::boolean then now() end
        from proctoring_sessions
        where id = ${sessionId} and mode = 'exam'
          and started_at is not null and ended_at is null
        on conflict (session_id) do update set
          computer_seen_at = excluded.computer_seen_at,
          recording_stopped_at = case when excluded.recording_stopped_at is not null
            then coalesce(status.recording_stopped_at, excluded.recording_stopped_at) end,
          face_away_at = case when excluded.face_away_at is not null
            then coalesce(status.face_away_at, excluded.face_away_at) end
      )
      select ${isPhoneActive} as is_active, seen_at from ${proctoringPhones}
      where session_id = ${sessionId} and replaced_at is null`);
    const [phone] = rows;
    return phone
      ? toPhoneStatus({
          isActive: phone.is_active,
          seenAt: phone.seen_at === null ? null : new Date(phone.seen_at),
        })
      : 'unpaired';
  }

  /**
   * 의심 장면이 달라질 수 있는 사실이나 담당자의 판단을 저장한 다음에 부른다. 계산하기 전에 이 서버가 꺼져도 버전이 어긋난 것을 보고
   * 나중에 다시 계산한다.
   */
  async markFactsChanged(sessionId: string): Promise<void> {
    await this.db
      .insert(proctoringStatuses)
      .values({ sessionId, factsVersion: 1 })
      .onConflictDoUpdate({
        target: proctoringStatuses.sessionId,
        set: { factsVersion: sql`${proctoringStatuses.factsVersion} + 1` },
      });
    this.onFactsChanged?.(sessionId);
  }

  async findFactsVersion(sessionId: string): Promise<number> {
    const [status] = await this.db
      .select({ factsVersion: proctoringStatuses.factsVersion })
      .from(proctoringStatuses)
      .where(eq(proctoringStatuses.sessionId, sessionId));
    return status?.factsVersion ?? 0;
  }

  /** 다른 서버가 더 새로운 사실로 계산해 두었으면 바꾸지 않는다. */
  async saveFlags(
    sessionId: string,
    flagsVersion: number,
    flags: readonly LastFlag[],
    unjudgedScenes: readonly UnjudgedScenes[],
  ): Promise<void> {
    const last = flags.at(-1);
    const summary = {
      flagsVersion,
      flagCount: flags.length,
      lastFlag: last
        ? { type: last.type, startedAt: last.startedAt, endedAt: last.endedAt }
        : null,
      unjudgedScenes: [...unjudgedScenes],
    };
    await this.db
      .insert(proctoringStatuses)
      .values({ sessionId, ...summary })
      .onConflictDoUpdate({
        target: proctoringStatuses.sessionId,
        set: summary,
        // 영상 폐기 직전에 계산을 시작한 얼굴 비교 결과도 다시 저장하지 않는다.
        setWhere: and(
          lte(proctoringStatuses.factsVersion, flagsVersion),
          lte(proctoringStatuses.flagsVersion, flagsVersion),
        ),
      });
  }
}
