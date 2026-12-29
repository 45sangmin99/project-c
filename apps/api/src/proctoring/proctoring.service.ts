import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type ComputerChannel,
  type CreateProctoringSession,
  type FaceCounts,
  FILE_RETENTION_DAYS,
  FRONT_WINDOW_MS,
  type HeadYaws,
  type ProctoringFlag,
  type ProctoringRecord,
  RECORD_RETENTION_DAYS,
  type RecordingChannel,
  recordingChannelSchema,
  type ReserveComputerSegment,
  type ReserveSegment,
} from '@project-c/contracts';
import {
  type Database,
  examInvites,
  exams,
  proctoringEvents,
  proctoringPhones,
  proctoringPhotos,
  proctoringSegments,
  proctoringSessions,
  proctoringVerdicts,
} from '@project-c/database';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DATABASE } from '../database/database.module.js';
import { InvitesService } from '../exams/invites.service.js';
import {
  type Attempt,
  isInProgress,
  isSameOrEarlierAttempt,
} from './attempts.js';
import { createFaceSpans, findUncheckedFaces } from './flags/face-spans.js';
import {
  type BrowserEvent,
  findFlags,
  getPeriod,
  type UnjudgedFlag,
} from './flags/find-flags.js';
import { groupBySession } from './flags/group-by-session.js';
import { addVerdicts, type StoredVerdict } from './flags/match-verdicts.js';
import { isPhoneActive } from './phone.service.js';
import { hasRequiredPhotos } from './photos/required-photos.js';
import { findRecordingGaps } from './recording-gaps.js';
import { RecordingStorage } from './recording-storage.js';
import {
  createAccessToken,
  hashAccessToken,
  isSameHash,
} from './session-access.js';
import {
  areFilesClosed,
  assertFilesOpen,
  filesColumns,
  getSessionPrefix,
  lockOpenFiles,
  toFilesResponse,
} from './session-files.js';
import {
  isNotExpired,
  type Transaction,
  type SessionState,
  sessionColumns,
} from './session-state.js';
import { canChangeFlags, NEARBY_MS } from './status/segment-facts.js';
import { StatusService } from './status/status.service.js';

/** 제한 시간이 가장 긴 문제의 조각 수보다 넉넉하게 잡는다. */
const MAX_SEGMENTS = 10_000;
const MAX_EVENTS = 10_000;
const CLEANUP_LIMIT = 100;
/** 준비만 하고 시작하지 않은 감독은 이 기간이 지나면 지운다. */
const UNSTARTED_RETENTION_DAYS = 1;
/** 종료에 걸친 조각이 끝난 뒤의 영상을 이보다 많이 담고 있으면 버린다. */
const MAX_OVERRUN_SECONDS = 10;
/** 업로드 주소의 유효 기간보다 길게 잡아, 늦게 올라온 파일까지 지운다. */
const LATE_UPLOAD_MINUTES = 10;

const COMPUTER_CHANNELS: readonly ComputerChannel[] = ['camera', 'screen'];
const PHONE_CHANNELS: readonly RecordingChannel[] = ['phone'];

/** 영상을 올리는 기기. 컴퓨터와 휴대폰은 서로 다른 토큰을 쓴다. */
export interface Uploader {
  readonly device: 'computer' | 'phone';
  readonly accessToken: string | undefined;
}

export interface CreatedSession {
  readonly session: SessionState;
  readonly accessToken: string;
}

interface StartedSession {
  readonly id: string;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
}

interface SessionSegment {
  readonly id: string;
  readonly channel: RecordingChannel;
  readonly startedAt: Date;
  readonly durationMs: number;
  readonly faceCounts: FaceCounts | null;
  readonly faceSimilarity: number | null;
  readonly headYaws: HeadYaws | null;
}

/** 의심 장면을 계산하는 데 쓰는, 판단하지 않은 사실 */
interface SessionFacts {
  readonly channels: readonly RecordingChannel[];
  /** 시작한 순서 */
  readonly segments: readonly SessionSegment[];
  readonly events: readonly BrowserEvent[];
}

/** 종료 전에 시작했고, 끝난 뒤의 영상은 조금만 담고 있는 조각 */
const isWithinSession = or(
  isNull(proctoringSessions.endedAt),
  and(
    lt(proctoringSegments.startedAt, proctoringSessions.endedAt),
    sql`${proctoringSegments.startedAt} + make_interval(secs => ${proctoringSegments.durationMs} / 1000.0) <= ${proctoringSessions.endedAt} + make_interval(secs => ${MAX_OVERRUN_SECONDS})`,
  ),
);

/** 이 감독의 초대. 연습이면 null이라 어떤 초대와도 같지 않다. */
function findInviteToken(tx: Pick<Database, 'select'>, sessionId: string) {
  return tx
    .select({ inviteToken: proctoringSessions.inviteToken })
    .from(proctoringSessions)
    .where(eq(proctoringSessions.id, sessionId));
}

@Injectable()
export class ProctoringService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: RecordingStorage,
    private readonly invites: InvitesService,
    private readonly status: StatusService,
  ) {}

  /** 기업 시험은 이 회원에게 묶인 초대이고 지금 응시할 수 있을 때만 만든다. */
  async createSession(
    input: CreateProctoringSession,
    userId: string,
  ): Promise<CreatedSession> {
    if (input.inviteToken !== null) {
      await this.invites.assertCanStart(
        input.inviteToken,
        userId,
        input.problemId,
      );
    }
    const accessToken = createAccessToken();
    const [session] = await this.db
      .insert(proctoringSessions)
      .values({
        mode: input.mode,
        problemId: input.problemId,
        inviteToken: input.inviteToken,
        userId,
        accessTokenHash: hashAccessToken(accessToken),
        expiresAt: sql`now() + make_interval(days => ${UNSTARTED_RETENTION_DAYS})`,
      })
      .returning(sessionColumns);
    return { session, accessToken };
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
      .where(and(eq(proctoringSessions.id, sessionId), isNotExpired));
    return (
      session !== undefined &&
      isSameHash(session.accessTokenHash, hashAccessToken(accessToken))
    );
  }

  /** 이 회원이 시작한 감독인지. 어느 브라우저로 시작했는지는 보지 않는다. */
  async isUserSession(sessionId: string, userId: string): Promise<boolean> {
    const [session] = await this.db
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          eq(proctoringSessions.userId, userId),
          isNotExpired,
        ),
      );
    return session !== undefined;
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
   * 기업 시험은 휴대폰이 촬영하고 있고 사진과 책상 정리, 배치를 모두 마쳐야 시작한다. 연습은 모두 없어도 시작한다.
   * 연습은 저장한 것이 없으므로 시작해도 하루만 둔다. 마치면 브라우저가 바로 지운다.
   */
  startSession(sessionId: string): Promise<SessionState> {
    return this.db.transaction(async (tx) => {
      // 사진을 다시 찍거나 휴대폰을 바꾸는 요청도 이 행을 잠근다. 잠근 다음에 새 쿼리로 조건을 봐야
      // 기다리는 동안 바뀐 사진과 휴대폰이 보인다.
      const [session] = await tx
        .select(sessionColumns)
        .from(proctoringSessions)
        .where(eq(proctoringSessions.id, sessionId))
        .for('update');
      if (!session) {
        throw new NotFoundException();
      }
      if (session.startedAt !== null) {
        return session;
      }
      const retentionDays = await findRetentionDays(tx, sessionId);
      const [started] = await tx
        .update(proctoringSessions)
        .set({
          startedAt: sql`now()`,
          ...(session.mode === 'exam'
            ? {
                expiresAt: sql`now() + make_interval(days => ${retentionDays})`,
                filesExpireAt: sql`now() + make_interval(days => ${Math.min(FILE_RETENTION_DAYS, retentionDays)})`,
              }
            : { filesExpireAt: sql`${proctoringSessions.expiresAt}` }),
        })
        .where(
          and(
            eq(proctoringSessions.id, sessionId),
            isNotExpired,
            or(
              eq(proctoringSessions.mode, 'practice'),
              and(
                exists(
                  tx
                    .select({ id: proctoringPhones.id })
                    .from(proctoringPhones)
                    .where(
                      and(
                        eq(proctoringPhones.sessionId, proctoringSessions.id),
                        isNull(proctoringPhones.replacedAt),
                        isPhoneActive,
                      ),
                    ),
                ),
                hasRequiredPhotos(tx),
              ),
            ),
          ),
        )
        .returning(sessionColumns);
      if (!started) {
        throw new ConflictException(
          '휴대폰을 연결하고 얼굴 사진, 신분증, 책상 정리, 배치를 모두 마쳐야 시작할 수 있습니다.',
        );
      }
      await tx
        .update(examInvites)
        .set({ state: 'in-progress', startedAt: sql`now()` })
        .where(
          and(
            eq(examInvites.token, findInviteToken(tx, sessionId)),
            eq(examInvites.state, 'not-started'),
          ),
        );
      return started;
    });
  }

  /** 끊긴 동안 끝낸 응시는 나중에 알려 오므로 브라우저가 적은 시각을 쓴다. */
  async endSession(sessionId: string, endedAt: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [ended] = await tx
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
        )
        .returning({ endedAt: proctoringSessions.endedAt });
      if (!ended) {
        return;
      }
      // 응시는 한 번뿐이다. 끝낸 초대로는 감독을 새로 만들 수 없다.
      await tx
        .update(examInvites)
        .set({
          state: 'completed',
          finishedAt: sql`greatest(${examInvites.startedAt}, ${ended.endedAt?.toISOString()}::timestamptz)`,
        })
        .where(
          and(
            eq(examInvites.token, findInviteToken(tx, sessionId)),
            eq(examInvites.state, 'in-progress'),
          ),
        );
    });
    await this.deleteLateFiles(sessionId);
    await this.status.markFactsChanged(sessionId);
  }

  /**
   * 휴대폰은 끝난 것을 늦게 알 수 있다. 끝난 뒤에 찍은 조각은 동의한 구간이 아니므로 파일을 지운다.
   * 지우지 못하면 실패로 응답한다. 브라우저가 끝을 다시 알리면 그때 다시 지운다.
   * 이미 준 주소로 뒤늦게 올라올 수 있어, 행은 정리 작업이 파일을 한 번 더 지울 때까지 남긴다.
   */
  private async deleteLateFiles(sessionId: string): Promise<void> {
    const late = await this.findLateSegments(
      eq(proctoringSessions.id, sessionId),
      MAX_SEGMENTS,
    );
    if (late.length === 0) {
      return;
    }
    await this.db
      .update(proctoringSegments)
      .set({ uploadedAt: null })
      .where(
        and(
          eq(proctoringSegments.sessionId, sessionId),
          inArray(
            proctoringSegments.id,
            late.map(({ id }) => id),
          ),
        ),
      );
    await this.storage.deleteFiles(
      late.map(({ id }) => getSegmentKey(sessionId, id)),
    );
  }

  /** 끝난 지 오래되어 더 올라올 수 없는 늦은 조각을 파일과 함께 지운다. */
  async deleteLateSegments(): Promise<void> {
    const late = await this.findLateSegments(
      lt(
        proctoringSessions.endedAt,
        sql`now() - make_interval(mins => ${LATE_UPLOAD_MINUTES})`,
      ),
      MAX_SEGMENTS,
    );
    if (late.length === 0) {
      return;
    }
    await this.storage.deleteFiles(
      late.map(({ id, sessionId }) => getSegmentKey(sessionId, id)),
    );
    await this.db.delete(proctoringSegments).where(
      inArray(
        proctoringSegments.id,
        late.map(({ id }) => id),
      ),
    );
  }

  private findLateSegments(
    condition: SQL,
    limit: number,
  ): Promise<{ id: string; sessionId: string }[]> {
    return this.db
      .select({
        id: proctoringSegments.id,
        sessionId: proctoringSegments.sessionId,
      })
      .from(proctoringSegments)
      .innerJoin(
        proctoringSessions,
        eq(proctoringSessions.id, proctoringSegments.sessionId),
      )
      .where(and(condition, not(sql`${isWithinSession}`)))
      .limit(limit);
  }

  /**
   * 업로드할 주소를 준다. 이미 받은 조각이면 null을 돌려준다. faces는 응시자의 컴퓨터가 웹캠에서 확인한 것이다.
   * 주소를 주는 사이에 폐기할 수 있다. 그 주소로 올라온 파일은 정리 작업이 한 번 더 지운다.
   */
  async reserveSegment(
    sessionId: string,
    segment: ReserveSegment,
    faces: Pick<
      ReserveComputerSegment,
      'faceCounts' | 'faceSimilarity' | 'headYaws'
    > = { faceCounts: null, faceSimilarity: null, headYaws: null },
  ): Promise<string | null> {
    const { mode, startedAt, endedAt } = await this.findSession(sessionId);
    if (mode === 'practice') {
      throw new GoneException('연습은 녹화하지 않습니다.');
    }
    if (startedAt === null) {
      throw new ConflictException('시작하지 않은 감독입니다.');
    }
    if (endedAt !== null && !isWithinEnd(segment, endedAt)) {
      throw new GoneException('감독이 끝난 뒤에 녹화한 영상입니다.');
    }
    await this.db.transaction(async (tx) => {
      await lockOpenFiles(tx, sessionId);
      await tx
        .insert(proctoringSegments)
        .values({
          id: segment.id,
          sessionId,
          channel: segment.channel,
          mimeType: segment.mimeType,
          byteSize: segment.byteSize,
          startedAt: new Date(segment.startedAt),
          durationMs: segment.durationMs,
          faceCounts: faces.faceCounts,
          faceSimilarity: faces.faceSimilarity,
          headYaws: faces.headYaws,
        })
        .onConflictDoNothing();
    });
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

  /**
   * 저장소에 파일이 온전히 있을 때만 받은 것으로 적는다.
   * 확인하는 사이에 휴대폰을 바꾸거나 감독이 끝날 수 있어, 권한과 구간을 수정 조건에 함께 넣는다.
   * 폐기도 그사이에 시작할 수 있으므로 감독의 행을 잠근 다음 다시 본다.
   */
  async confirmSegment(
    sessionId: string,
    segmentId: string,
    { device, accessToken }: Uploader,
  ): Promise<void> {
    if (accessToken === undefined) {
      throw new NotFoundException();
    }
    await assertFilesOpen(this.db, sessionId);
    const tokenHash = hashAccessToken(accessToken);
    const isPhone = device === 'phone';
    const channels = isPhone ? PHONE_CHANNELS : COMPUTER_CHANNELS;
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
    const confirmed = await this.db.transaction(async (tx) => {
      await lockOpenFiles(tx, sessionId);
      return tx
        .update(proctoringSegments)
        .set({ uploadedAt: sql`now()` })
        .from(proctoringSessions)
        .where(
          and(
            eq(proctoringSegments.id, segmentId),
            eq(proctoringSegments.sessionId, sessionId),
            inArray(proctoringSegments.channel, channels),
            eq(proctoringSessions.id, proctoringSegments.sessionId),
            isPhone
              ? exists(
                  tx
                    .select({ id: proctoringPhones.id })
                    .from(proctoringPhones)
                    .where(
                      and(
                        eq(proctoringPhones.sessionId, sessionId),
                        eq(proctoringPhones.accessTokenHash, tokenHash),
                        or(
                          isNull(proctoringPhones.replacedAt),
                          lt(
                            proctoringSegments.startedAt,
                            proctoringPhones.replacedAt,
                          ),
                        ),
                      ),
                    ),
                )
              : eq(proctoringSessions.accessTokenHash, tokenHash),
            isWithinSession,
          ),
        )
        .returning({ id: proctoringSegments.id });
    });
    if (confirmed.length === 0) {
      throw new GoneException('더 받을 수 없는 영상입니다.');
    }
    if (await this.canChangeFlags(sessionId, segmentId)) {
      await this.status.markFactsChanged(sessionId);
    }
  }

  private async canChangeFlags(
    sessionId: string,
    segmentId: string,
  ): Promise<boolean> {
    const added = alias(proctoringSegments, 'added');
    const nearby = sql`make_interval(secs => ${NEARBY_MS / 1000})`;
    // 웹캠의 조각이면 그 사람의 정면을 알 수 있을 만큼 웹캠의 조각을 더 멀리 읽는다.
    const widest = sql`case when ${added.channel} = 'camera'
      then make_interval(secs => ${FRONT_WINDOW_MS / 1000}) else ${nearby} end`;
    const segments = await this.db
      .select({
        id: proctoringSegments.id,
        channel: proctoringSegments.channel,
        startedAt: proctoringSegments.startedAt,
        durationMs: proctoringSegments.durationMs,
        faceCounts: proctoringSegments.faceCounts,
        faceSimilarity: proctoringSegments.faceSimilarity,
        headYaws: proctoringSegments.headYaws,
        session: {
          startedAt: proctoringSessions.startedAt,
          endedAt: proctoringSessions.endedAt,
          hasPhone: sql<boolean>`exists (${this.db
            .select({ id: proctoringPhones.id })
            .from(proctoringPhones)
            .where(eq(proctoringPhones.sessionId, sessionId))})`,
        },
      })
      .from(added)
      .innerJoin(proctoringSessions, eq(proctoringSessions.id, added.sessionId))
      .innerJoin(
        proctoringSegments,
        and(
          eq(proctoringSegments.sessionId, added.sessionId),
          isNotNull(proctoringSegments.uploadedAt),
          sql`${proctoringSegments.startedAt} between ${added.startedAt} - ${widest} and ${added.startedAt} + ${widest}`,
          or(
            eq(proctoringSegments.channel, 'camera'),
            sql`${proctoringSegments.startedAt} between ${added.startedAt} - ${nearby} and ${added.startedAt} + ${nearby}`,
          ),
        ),
      )
      .where(and(eq(added.id, segmentId), eq(added.sessionId, sessionId)));
    const segment = segments.find(({ id }) => id === segmentId);
    if (!segment?.session.startedAt) {
      return false;
    }
    const { startedAt, endedAt, hasPhone } = segment.session;
    return canChangeFlags(
      segment,
      segments.filter(({ id }) => id !== segmentId),
      {
        startedAt,
        endedAt,
        channels: hasPhone ? recordingChannelSchema.options : COMPUTER_CHANNELS,
      },
    );
  }

  async createVideoUrl(sessionId: string, segmentId: string): Promise<string> {
    await assertFilesOpen(this.db, sessionId);
    const segment = await this.findSegment(sessionId, segmentId);
    if (segment.uploadedAt === null) {
      throw new NotFoundException();
    }
    return this.storage.createDownloadUrl(getSegmentKey(sessionId, segmentId));
  }

  /** 응시자가 자기 기록을 볼 때 쓴다. 담당자의 판단은 알리지 않는다. */
  async findRecord(sessionId: string): Promise<ProctoringRecord> {
    const { record, flags } = await this.findLatestRecord(
      eq(proctoringSessions.id, sessionId),
    );
    return { ...record, flags: addVerdicts(flags, []) };
  }

  /** 같은 초대로 여러 번 시작했으면 마지막 것을 돌려준다. */
  async findRecordByInvite(inviteToken: string): Promise<ProctoringRecord> {
    const { record, flags } = await this.findLatestRecord(
      eq(proctoringSessions.inviteToken, inviteToken),
    );
    const verdicts = await this.findVerdicts(record.id);
    return { ...record, flags: addVerdicts(flags, verdicts) };
  }

  /** 담당자의 판단을 붙인 의심 장면. 시작하지 않은 감독이면 undefined다. */
  async findJudgedFlags(
    sessionId: string,
  ): Promise<ProctoringFlag[] | undefined> {
    const flags = (await this.findFlagsBySession([sessionId])).get(sessionId);
    return flags && addVerdicts(flags, await this.findVerdicts(sessionId));
  }

  private findVerdicts(sessionId: string): Promise<StoredVerdict[]> {
    return this.db
      .select({
        flagKey: proctoringVerdicts.flagKey,
        verdict: proctoringVerdicts.verdict,
      })
      .from(proctoringVerdicts)
      .where(eq(proctoringVerdicts.sessionId, sessionId));
  }

  /** 시작한 감독의 의심 장면을 감독의 ID로 찾을 수 있게 돌려준다. */
  async findFlagsBySession(
    sessionIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnjudgedFlag[]>> {
    const sessions = await this.db
      .select({
        id: proctoringSessions.id,
        startedAt: proctoringSessions.startedAt,
        endedAt: proctoringSessions.endedAt,
      })
      .from(proctoringSessions)
      .where(inArray(proctoringSessions.id, [...sessionIds]));
    const started = sessions.flatMap(({ id, startedAt, endedAt }) =>
      startedAt ? [{ id, startedAt, endedAt }] : [],
    );
    const factsById = await this.readFacts(started);
    return new Map(
      started.map((session) => [
        session.id,
        findSessionFlags(session, getFacts(factsById, session.id)),
      ]),
    );
  }

  /**
   * 기업 시험의 기록은 응시자가 지울 수 없다. 연습은 파일을 받지 않아 늦게 올라올 것이 없으므로 행까지 바로 지운다.
   */
  async deletePracticeSession(sessionId: string): Promise<void> {
    const { mode } = await this.findSession(sessionId);
    if (mode !== 'practice') {
      throw new ForbiddenException('기업 시험의 기록은 지울 수 없습니다.');
    }
    await this.db
      .delete(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
  }

  /**
   * 준비만 하고 나간 감독을 지운다. 시작 응답을 받지 못해 응시자가 모르고 취소할 수 있으므로, 시작한 감독은 남긴다.
   * 먼저 만료시키면 그 뒤로는 시작할 수 없고, 지우다 실패해도 정리 작업이 다시 지운다.
   */
  async cancelPreparation(sessionId: string): Promise<void> {
    const canceled = await this.db
      .update(proctoringSessions)
      .set({ expiresAt: sql`now()` })
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          isNull(proctoringSessions.startedAt),
        ),
      )
      .returning({ id: proctoringSessions.id });
    if (canceled.length === 0) {
      throw new ConflictException('이미 시작한 감독입니다.');
    }
    await this.deleteExpiredSession(sessionId);
  }

  private async deleteExpiredSession(sessionId: string): Promise<void> {
    await this.storage.deleteFolder(getSessionPrefix(sessionId));
    await this.deleteRows([sessionId]);
  }

  /**
   * 파일을 다 지운 감독의 기록을 지우고, 완전히 지운 감독의 수를 돌려준다.
   * 만료되기 전에 준 주소로 파일이 늦게 올라올 수 있어, 감독의 행은 정리 작업이 폴더를 한 번 더 지울 때까지 남긴다.
   */
  private deleteRows(sessionIds: string[]): Promise<number> {
    return this.db.transaction(async (tx) => {
      for (const table of [
        proctoringSegments,
        proctoringPhotos,
        proctoringEvents,
        proctoringVerdicts,
        proctoringPhones,
      ]) {
        await tx.delete(table).where(inArray(table.sessionId, sessionIds));
      }
      const deleted = await tx
        .delete(proctoringSessions)
        .where(
          and(
            inArray(proctoringSessions.id, sessionIds),
            lt(
              proctoringSessions.expiresAt,
              sql`now() - make_interval(mins => ${LATE_UPLOAD_MINUTES})`,
            ),
          ),
        )
        .returning({ id: proctoringSessions.id });
      return deleted.length;
    });
  }

  /** 보관 기간이 지난 감독을 지우고 지운 개수를 돌려준다. */
  async deleteExpiredSessions(): Promise<number> {
    const expired = await this.db
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(not(isNotExpired))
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
    const count = deletedIds.length > 0 ? await this.deleteRows(deletedIds) : 0;
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) {
      throw new Error('보관 기간이 지난 영상을 일부 지우지 못했습니다.', {
        cause: failure.reason,
      });
    }
    return count;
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

  private async findLatestRecord(condition: SQL): Promise<{
    record: Omit<ProctoringRecord, 'flags'>;
    flags: readonly UnjudgedFlag[];
  }> {
    const [session] = await this.db
      .select({
        ...sessionColumns,
        ...filesColumns,
        inviteToken: proctoringSessions.inviteToken,
      })
      .from(proctoringSessions)
      .where(
        and(condition, isNotNull(proctoringSessions.startedAt), isNotExpired),
      )
      .orderBy(desc(proctoringSessions.startedAt))
      .limit(1);
    if (!session || session.startedAt === null) {
      throw new NotFoundException();
    }
    const { id, startedAt, endedAt } = session;
    const [factsById, review] = await Promise.all([
      this.readFacts([{ id, startedAt, endedAt }]),
      this.findReviewScope({
        id,
        startedAt,
        inviteToken: session.inviteToken,
      }),
    ]);
    const facts = getFacts(factsById, id);
    const period = getPeriod({ startedAt, endedAt, now: new Date() });
    const cameraSegments = pickCamera(facts);
    const endMs = endedAt?.getTime() ?? Infinity;
    return {
      record: {
        id,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt?.toISOString() ?? null,
        expiresAt: session.expiresAt.toISOString(),
        files: toFilesResponse(session),
        ...review,
        segments: facts.segments.map((segment) => ({
          id: segment.id,
          channel: segment.channel,
          startedAt: segment.startedAt.toISOString(),
          // 끝에 걸친 조각은 끝난 시각까지만 보여 준다.
          durationMs: Math.max(
            1,
            Math.min(segment.durationMs, endMs - segment.startedAt.getTime()),
          ),
        })),
        gaps: findRecordingGaps({ startedAt, endedAt, ...facts }),
        comparedFaceCount: cameraSegments.filter(
          ({ faceSimilarity }) => faceSimilarity !== null,
        ).length,
        uncheckedFaces: findUncheckedFaces(
          cameraSegments,
          createFaceSpans(cameraSegments, period),
          period,
        ),
      },
      flags: findSessionFlags({ id, startedAt, endedAt }, facts),
    };
  }

  /** 검토를 완료하면 함께 폐기할 앞선 응시의 수와, 이 응시를 아직 하고 있어 완료할 수 없는지 */
  private async findReviewScope(
    attempt: Attempt,
  ): Promise<Pick<ProctoringRecord, 'earlierAttemptCount' | 'isInProgress'>> {
    const [earlierAttemptCount, activeCount] = await Promise.all([
      this.db.$count(
        proctoringSessions,
        and(
          isSameOrEarlierAttempt(attempt),
          ne(proctoringSessions.id, attempt.id),
          not(areFilesClosed),
        ),
      ),
      this.db.$count(
        proctoringSessions,
        and(eq(proctoringSessions.id, attempt.id), isInProgress),
      ),
    ]);
    return { earlierAttemptCount, isInProgress: activeCount > 0 };
  }

  private async readFacts(
    sessions: readonly StartedSession[],
  ): Promise<ReadonlyMap<string, SessionFacts>> {
    const ids = sessions.map(({ id }) => id);
    const [phones, segments, events] = await Promise.all([
      this.db
        .selectDistinct({ sessionId: proctoringPhones.sessionId })
        .from(proctoringPhones)
        .where(inArray(proctoringPhones.sessionId, ids)),
      this.db
        .select({
          sessionId: proctoringSegments.sessionId,
          id: proctoringSegments.id,
          channel: proctoringSegments.channel,
          startedAt: proctoringSegments.startedAt,
          durationMs: proctoringSegments.durationMs,
          faceCounts: proctoringSegments.faceCounts,
          faceSimilarity: proctoringSegments.faceSimilarity,
          headYaws: proctoringSegments.headYaws,
        })
        .from(proctoringSegments)
        .innerJoin(
          proctoringSessions,
          eq(proctoringSessions.id, proctoringSegments.sessionId),
        )
        .where(
          and(
            isWithinSession,
            inArray(proctoringSegments.sessionId, ids),
            isNotNull(proctoringSegments.uploadedAt),
          ),
        )
        .orderBy(asc(proctoringSegments.startedAt))
        .limit(MAX_SEGMENTS * ids.length),
      this.db
        .select({
          sessionId: proctoringEvents.sessionId,
          type: proctoringEvents.type,
          startedAt: proctoringEvents.startedAt,
          endedAt: proctoringEvents.endedAt,
        })
        .from(proctoringEvents)
        .where(inArray(proctoringEvents.sessionId, ids))
        .orderBy(asc(proctoringEvents.startedAt))
        .limit(MAX_EVENTS * ids.length),
    ]);
    const withPhone = new Set(phones.map(({ sessionId }) => sessionId));
    const segmentsById = groupBySession(segments);
    const eventsById = groupBySession(events);
    return new Map(
      ids.map((id) => [
        id,
        {
          channels: withPhone.has(id)
            ? recordingChannelSchema.options
            : COMPUTER_CHANNELS,
          segments: segmentsById.get(id) ?? [],
          events: eventsById.get(id) ?? [],
        },
      ]),
    );
  }
}

function getFacts(
  factsById: ReadonlyMap<string, SessionFacts>,
  sessionId: string,
): SessionFacts {
  const facts = factsById.get(sessionId);
  if (!facts) {
    throw new Error(`읽지 않은 감독: ${sessionId}`);
  }
  return facts;
}

function pickCamera({ segments }: SessionFacts): SessionSegment[] {
  return segments.filter(({ channel }) => channel === 'camera');
}

function findSessionFlags(
  { startedAt, endedAt }: StartedSession,
  facts: SessionFacts,
): UnjudgedFlag[] {
  return findFlags({
    startedAt,
    endedAt,
    now: new Date(),
    events: facts.events,
    cameraSegments: pickCamera(facts),
    gaps: findRecordingGaps({ startedAt, endedAt, ...facts }),
  });
}

function getSegmentKey(sessionId: string, segmentId: string): string {
  return `${getSessionPrefix(sessionId)}segments/${segmentId}`;
}

function isWithinEnd(
  { startedAt, durationMs }: ReserveSegment,
  endedAt: Date,
): boolean {
  const startMs = Date.parse(startedAt);
  return (
    startMs < endedAt.getTime() &&
    startMs + durationMs <= endedAt.getTime() + MAX_OVERRUN_SECONDS * 1000
  );
}

/** 영상과 사진을 뺀 기록을 보관하는 날. 응시 전에 안내한 대로 기업이 정한 기간을 쓴다. */
async function findRetentionDays(
  tx: Transaction,
  sessionId: string,
): Promise<number> {
  const [exam] = await tx
    .select({ retentionDays: exams.retentionDays })
    .from(proctoringSessions)
    .innerJoin(
      examInvites,
      eq(examInvites.token, proctoringSessions.inviteToken),
    )
    .innerJoin(exams, eq(exams.id, examInvites.examId))
    .where(eq(proctoringSessions.id, sessionId));
  return exam?.retentionDays ?? RECORD_RETENTION_DAYS;
}
