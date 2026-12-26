import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type ComputerChannel,
  type CreateProctoringSession,
  type ProctoringRecord,
  type RecordingChannel,
  recordingChannelSchema,
  type ReserveSegment,
} from '@project-c/contracts';
import {
  type Database,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { isPhoneActive } from './phone.service.js';
import { findRecordingGaps } from './recording-gaps.js';
import { RecordingStorage } from './recording-storage.js';
import {
  createAccessToken,
  hashAccessToken,
  isSameHash,
} from './session-access.js';
import { type SessionState, sessionColumns } from './session-state.js';

/** 시험 테이블이 생기면 기업이 정한 기간을 쓴다. */
const RETENTION_DAYS = 90;
/** 제한 시간이 가장 긴 문제의 조각 수보다 넉넉하게 잡는다. */
const MAX_SEGMENTS = 10_000;
const CLEANUP_LIMIT = 100;

export const COMPUTER_CHANNELS: readonly ComputerChannel[] = [
  'camera',
  'screen',
];
export const PHONE_CHANNELS: readonly RecordingChannel[] = ['phone'];

export interface CreatedSession {
  readonly session: SessionState;
  readonly accessToken: string;
  readonly expiresAt: Date;
}

@Injectable()
export class ProctoringService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: RecordingStorage,
  ) {}

  async createSession(input: CreateProctoringSession): Promise<CreatedSession> {
    const accessToken = createAccessToken();
    const [created] = await this.db
      .insert(proctoringSessions)
      .values({
        mode: input.mode,
        problemId: input.problemId,
        inviteToken: input.inviteToken,
        accessTokenHash: hashAccessToken(accessToken),
        expiresAt: sql`now() + make_interval(days => ${RETENTION_DAYS})`,
      })
      .returning({
        ...sessionColumns,
        expiresAt: proctoringSessions.expiresAt,
      });
    const { expiresAt, ...session } = created;
    return { session, accessToken, expiresAt };
  }

  async isOwner(
    sessionId: string,
    accessToken: string | undefined,
  ): Promise<boolean> {
    if (accessToken === undefined) {
      return false;
    }
    const [session] = await this.db
      .select({ accessTokenHash: proctoringSessions.accessTokenHash })
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
    return (
      session !== undefined &&
      isSameHash(session.accessTokenHash, hashAccessToken(accessToken))
    );
  }

  async findSession(sessionId: string): Promise<SessionState> {
    const [session] = await this.db
      .select(sessionColumns)
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
    if (!session) {
      throw new NotFoundException();
    }
    return session;
  }

  /**
   * 다시 불러도 처음 시작한 시각이 바뀌지 않는다.
   * 기업 시험은 휴대폰이 촬영하고 있어야 시작한다. 연습은 휴대폰 없이도 시작한다.
   */
  async startSession(sessionId: string): Promise<SessionState> {
    await this.db
      .update(proctoringSessions)
      .set({ startedAt: sql`now()` })
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          isNull(proctoringSessions.startedAt),
          or(eq(proctoringSessions.mode, 'practice'), isPhoneActive),
        ),
      );
    const session = await this.findSession(sessionId);
    if (session.startedAt === null) {
      throw new ConflictException('휴대폰을 연결해야 시작할 수 있습니다.');
    }
    return session;
  }

  /** 끊긴 동안 끝낸 응시는 나중에 알려 오므로 브라우저가 적은 시각을 쓴다. */
  async endSession(sessionId: string, endedAt: Date): Promise<void> {
    await this.db
      .update(proctoringSessions)
      .set({
        endedAt: sql`least(now(), greatest(${proctoringSessions.startedAt}, ${endedAt.toISOString()}::timestamptz))`,
      })
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          isNotNull(proctoringSessions.startedAt),
          isNull(proctoringSessions.endedAt),
        ),
      );
  }

  /** 업로드할 주소를 준다. 이미 받은 조각이면 null을 돌려준다. */
  async reserveSegment(
    sessionId: string,
    segment: ReserveSegment,
  ): Promise<string | null> {
    const { startedAt } = await this.findSession(sessionId);
    if (startedAt === null) {
      throw new ConflictException('시작하지 않은 감독입니다.');
    }
    await this.db
      .insert(proctoringSegments)
      .values({
        id: segment.id,
        sessionId,
        channel: segment.channel,
        mimeType: segment.mimeType,
        byteSize: segment.byteSize,
        startedAt: new Date(segment.startedAt),
        durationMs: segment.durationMs,
      })
      .onConflictDoNothing();
    // 같은 ID의 다른 채널 조각이 있으면 그 파일을 덮어쓰지 못하게 한다.
    const saved = await this.findSegment(sessionId, segment.id, [
      segment.channel,
    ]);
    if (saved.uploadedAt !== null) {
      return null;
    }
    return this.storage.createUploadUrl({
      key: getSegmentKey(sessionId, segment.id),
      mimeType: saved.mimeType,
      byteSize: saved.byteSize,
    });
  }

  /** 저장소에 파일이 온전히 있을 때만 받은 것으로 적는다. */
  async confirmSegment(
    sessionId: string,
    segmentId: string,
    channels: readonly RecordingChannel[],
  ): Promise<void> {
    const segment = await this.findSegment(sessionId, segmentId, channels);
    if (segment.uploadedAt !== null) {
      return;
    }
    const byteSize = await this.storage.findByteSize(
      getSegmentKey(sessionId, segmentId),
    );
    if (byteSize !== segment.byteSize) {
      throw new ConflictException('저장소에 영상이 없습니다.');
    }
    await this.db
      .update(proctoringSegments)
      .set({ uploadedAt: sql`now()` })
      .where(
        and(
          eq(proctoringSegments.id, segmentId),
          eq(proctoringSegments.sessionId, sessionId),
        ),
      );
  }

  async createVideoUrl(sessionId: string, segmentId: string): Promise<string> {
    const segment = await this.findSegment(sessionId, segmentId);
    if (segment.uploadedAt === null) {
      throw new NotFoundException();
    }
    return this.storage.createDownloadUrl(getSegmentKey(sessionId, segmentId));
  }

  findRecord(sessionId: string): Promise<ProctoringRecord> {
    return this.findLatestRecord(eq(proctoringSessions.id, sessionId));
  }

  /** 같은 초대로 여러 번 시작했으면 마지막 것을 돌려준다. */
  findRecordByInvite(inviteToken: string): Promise<ProctoringRecord> {
    return this.findLatestRecord(
      eq(proctoringSessions.inviteToken, inviteToken),
    );
  }

  /**
   * 기업 시험의 기록은 응시자가 지울 수 없다.
   * 파일을 먼저 지운다. 파일을 지우지 못하면 기록이 남아 다시 지울 수 있다.
   */
  async deletePracticeSession(sessionId: string): Promise<void> {
    const { mode } = await this.findSession(sessionId);
    if (mode !== 'practice') {
      throw new ForbiddenException('기업 시험의 기록은 지울 수 없습니다.');
    }
    await this.storage.deleteFolder(getSessionPrefix(sessionId));
    await this.db
      .delete(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
  }

  /** 보관 기간이 지난 감독을 지우고 지운 개수를 돌려준다. */
  async deleteExpiredSessions(): Promise<number> {
    const expired = await this.db
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(lt(proctoringSessions.expiresAt, sql`now()`))
      .orderBy(asc(proctoringSessions.expiresAt))
      .limit(CLEANUP_LIMIT);
    const results = await Promise.allSettled(
      expired.map(async ({ id }) => {
        await this.storage.deleteFolder(getSessionPrefix(id));
        return id;
      }),
    );
    const deletedIds = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    if (deletedIds.length > 0) {
      await this.db
        .delete(proctoringSessions)
        .where(inArray(proctoringSessions.id, deletedIds));
    }
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) {
      throw new Error('보관 기간이 지난 영상을 일부 지우지 못했습니다.', {
        cause: failure.reason,
      });
    }
    return deletedIds.length;
  }

  private async findSegment(
    sessionId: string,
    segmentId: string,
    channels: readonly RecordingChannel[] = recordingChannelSchema.options,
  ) {
    const [segment] = await this.db
      .select({
        mimeType: proctoringSegments.mimeType,
        byteSize: proctoringSegments.byteSize,
        uploadedAt: proctoringSegments.uploadedAt,
      })
      .from(proctoringSegments)
      .where(
        and(
          eq(proctoringSegments.id, segmentId),
          eq(proctoringSegments.sessionId, sessionId),
          inArray(proctoringSegments.channel, channels),
        ),
      );
    if (!segment) {
      throw new NotFoundException();
    }
    return segment;
  }

  private async findLatestRecord(condition: SQL): Promise<ProctoringRecord> {
    const [session] = await this.db
      .select({
        ...sessionColumns,
        expiresAt: proctoringSessions.expiresAt,
        hasPhone: sql<boolean>`${proctoringSessions.phoneAccessHash} is not null`,
      })
      .from(proctoringSessions)
      .where(and(condition, isNotNull(proctoringSessions.startedAt)))
      .orderBy(desc(proctoringSessions.startedAt))
      .limit(1);
    if (!session || session.startedAt === null) {
      throw new NotFoundException();
    }
    const segments = await this.db
      .select({
        id: proctoringSegments.id,
        channel: proctoringSegments.channel,
        startedAt: proctoringSegments.startedAt,
        durationMs: proctoringSegments.durationMs,
      })
      .from(proctoringSegments)
      .where(
        and(
          eq(proctoringSegments.sessionId, session.id),
          isNotNull(proctoringSegments.uploadedAt),
        ),
      )
      .orderBy(asc(proctoringSegments.startedAt))
      .limit(MAX_SEGMENTS);
    return {
      id: session.id,
      startedAt: session.startedAt.toISOString(),
      endedAt: session.endedAt?.toISOString() ?? null,
      expiresAt: session.expiresAt.toISOString(),
      segments: segments.map((segment) => ({
        id: segment.id,
        channel: segment.channel,
        startedAt: segment.startedAt.toISOString(),
        durationMs: segment.durationMs,
      })),
      gaps: findRecordingGaps({
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        channels: session.hasPhone
          ? recordingChannelSchema.options
          : COMPUTER_CHANNELS,
        segments,
      }),
    };
  }
}

function getSessionPrefix(sessionId: string): string {
  return `proctoring/${sessionId}/`;
}

function getSegmentKey(sessionId: string, segmentId: string): string {
  return `${getSessionPrefix(sessionId)}segments/${segmentId}`;
}
