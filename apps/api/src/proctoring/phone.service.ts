import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PhonePairing, PhoneStatus } from '@project-c/contracts';
import {
  type Database,
  proctoringPhones,
  proctoringPhotos,
  proctoringSessions,
} from '@project-c/database';
import { and, eq, gt, isNull, type SQL, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { createAccessToken, hashAccessToken } from './session-access.js';
import {
  isNotExpired,
  type SessionState,
  sessionColumns,
} from './session-state.js';

const PAIRING_LIFETIME_MS = 3 * 60 * 1000;
/** 휴대폰은 1~4초마다 알린다. 한두 번 놓친 것은 끊긴 것으로 보지 않는다. */
const LOST_AFTER_SECONDS = 10;
/** 휴대폰이 바로 받지 못한 촬영 요청은 버린다. 응시자가 잊은 뒤에 찍히지 않게 한다. */
const SHOT_LIFETIME_SECONDS = 10;

/** 휴대폰이 조금 전까지 촬영하고 있었는지 */
export const isPhoneActive: SQL<boolean> = sql<boolean>`coalesce(${proctoringPhones.seenAt} > now() - make_interval(secs => ${LOST_AFTER_SECONDS}), false)`;

export interface PhoneSessionState extends SessionState {
  /** 휴대폰이 배치 사진을 찍어야 하면 그 요청의 ID */
  readonly placementShotId: string | null;
}

export interface ConnectedPhone {
  readonly session: SessionState;
  readonly accessToken: string;
}

export interface Phone {
  /** 지금 쓰는 휴대폰이면 null이다. */
  readonly replacedAt: Date | null;
}

/** QR 코드로 연결한 휴대폰 */
@Injectable()
export class PhoneService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** 새 토큰을 만들면 앞서 만든 토큰은 쓸 수 없다. 이미 연결한 휴대폰은 그대로 둔다. */
  async createPairing(sessionId: string): Promise<PhonePairing> {
    const token = createAccessToken();
    const updated = await this.db
      .update(proctoringSessions)
      .set({
        phonePairingHash: hashAccessToken(token),
        phonePairingExpiresAt: sql`now() + make_interval(secs => ${PAIRING_LIFETIME_MS / 1000})`,
      })
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          isNull(proctoringSessions.endedAt),
          isNotExpired,
        ),
      )
      .returning({ id: proctoringSessions.id });
    if (updated.length === 0) {
      throw new ConflictException('이미 끝난 감독입니다.');
    }
    return { token, lifetimeMs: PAIRING_LIFETIME_MS };
  }

  /**
   * 토큰을 지운 요청만 휴대폰을 연결한다. 동시에 써도 하나만 지울 수 있으므로 하나만 연결된다.
   * 이전 휴대폰은 이때까지 찍은 영상만 계속 올릴 수 있다.
   */
  connect(token: string): Promise<ConnectedPhone> {
    const accessToken = createAccessToken();
    return this.db.transaction(async (tx) => {
      const [session] = await tx
        .update(proctoringSessions)
        .set({ phonePairingHash: null, phonePairingExpiresAt: null })
        .where(
          and(
            eq(proctoringSessions.phonePairingHash, hashAccessToken(token)),
            gt(proctoringSessions.phonePairingExpiresAt, sql`now()`),
            isNull(proctoringSessions.endedAt),
            isNotExpired,
          ),
        )
        .returning(sessionColumns);
      if (!session) {
        throw new NotFoundException();
      }
      await tx
        .update(proctoringPhones)
        .set({ replacedAt: sql`now()` })
        .where(
          and(
            eq(proctoringPhones.sessionId, session.id),
            isNull(proctoringPhones.replacedAt),
          ),
        );
      if (session.startedAt === null) {
        // 새로 연결한 휴대폰은 다른 자리에 있으므로 배치를 다시 확인한다.
        await tx
          .update(proctoringPhotos)
          .set({ acceptedAt: null })
          .where(
            and(
              eq(proctoringPhotos.sessionId, session.id),
              eq(proctoringPhotos.kind, 'placement'),
            ),
          );
      }
      await tx.insert(proctoringPhones).values({
        sessionId: session.id,
        accessTokenHash: hashAccessToken(accessToken),
        // now()는 잠금을 기다리기 전의 시각이다. 그사이에 받은 이전 휴대폰의 사진보다 늦은 시각을 적는다.
        createdAt: sql`clock_timestamp()`,
      });
      return { session, accessToken };
    });
  }

  /** 휴대폰 없이 연습할 때 쓴다. 시작한 뒤에 끊으면 빈 구간이 기록에서 사라지므로 막는다. */
  async disconnect(sessionId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(proctoringSessions)
        .set({ phonePairingHash: null, phonePairingExpiresAt: null })
        .where(
          and(
            eq(proctoringSessions.id, sessionId),
            eq(proctoringSessions.mode, 'practice'),
            isNull(proctoringSessions.startedAt),
          ),
        )
        .returning({ id: proctoringSessions.id });
      if (updated.length === 0) {
        throw new ConflictException(
          '시작하지 않은 연습에서만 끊을 수 있습니다.',
        );
      }
      await tx
        .delete(proctoringPhones)
        .where(eq(proctoringPhones.sessionId, sessionId));
    });
  }

  /** 연결한 적이 있는 휴대폰을 찾는다. 다른 휴대폰으로 바꿨어도 찾는다. */
  async findPhone(
    sessionId: string,
    accessToken: string | undefined,
  ): Promise<Phone | undefined> {
    if (accessToken === undefined) {
      return undefined;
    }
    const [phone] = await this.db
      .select({ replacedAt: proctoringPhones.replacedAt })
      .from(proctoringPhones)
      .innerJoin(
        proctoringSessions,
        eq(proctoringSessions.id, proctoringPhones.sessionId),
      )
      .where(
        and(
          eq(proctoringPhones.sessionId, sessionId),
          eq(proctoringPhones.accessTokenHash, hashAccessToken(accessToken)),
          isNotExpired,
        ),
      );
    return phone;
  }

  /** 바꾼 휴대폰은 바꾸기 전에 찍은 영상만 올릴 수 있다. */
  async checkCanUpload(
    sessionId: string,
    accessToken: string | undefined,
    startedAt: Date,
  ): Promise<void> {
    const phone = await this.findPhone(sessionId, accessToken);
    if (!phone) {
      throw new NotFoundException();
    }
    if (phone.replacedAt !== null && startedAt >= phone.replacedAt) {
      throw new GoneException('다른 휴대폰으로 바꾼 뒤에 찍은 영상입니다.');
    }
  }

  /** 다른 휴대폰을 막 연결했을 수 있어, 확인과 수정을 쿼리 하나로 한다. */
  async recordHeartbeat(
    sessionId: string,
    accessToken: string,
    isActive: boolean,
  ): Promise<PhoneSessionState> {
    const [session] = await this.db
      .update(proctoringPhones)
      .set({ seenAt: isActive ? sql`now()` : null })
      .from(proctoringSessions)
      .where(
        and(
          eq(proctoringPhones.sessionId, sessionId),
          eq(proctoringPhones.accessTokenHash, hashAccessToken(accessToken)),
          isNull(proctoringPhones.replacedAt),
          eq(proctoringSessions.id, proctoringPhones.sessionId),
        ),
      )
      .returning({
        ...sessionColumns,
        placementShotId: sql<
          string | null
        >`case when ${proctoringSessions.placementShotAt} > now() - make_interval(secs => ${SHOT_LIFETIME_SECONDS}) then ${proctoringSessions.placementShotId} end`,
      });
    if (!session) {
      throw new ForbiddenException('다른 휴대폰으로 바꿨습니다.');
    }
    return session;
  }

  /** 세워 둔 휴대폰에 배치 사진을 찍게 한다. 휴대폰은 다음 소식을 보낼 때 안다. */
  async requestPlacementShot(sessionId: string): Promise<void> {
    const updated = await this.db
      .update(proctoringSessions)
      .set({ placementShotId: randomUUID(), placementShotAt: sql`now()` })
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          isNull(proctoringSessions.startedAt),
          isNotExpired,
        ),
      )
      .returning({ id: proctoringSessions.id });
    if (updated.length === 0) {
      throw new ConflictException('시작한 뒤에는 배치를 바꿀 수 없습니다.');
    }
  }

  async findStatus(sessionId: string): Promise<PhoneStatus> {
    const [phone] = await this.db
      .select({ isActive: isPhoneActive, seenAt: proctoringPhones.seenAt })
      .from(proctoringPhones)
      .where(
        and(
          eq(proctoringPhones.sessionId, sessionId),
          isNull(proctoringPhones.replacedAt),
        ),
      );
    return phone ? toPhoneStatus(phone) : 'unpaired';
  }
}

export function toPhoneStatus({
  isActive,
  seenAt,
}: {
  readonly isActive: boolean;
  readonly seenAt: Date | null;
}): Exclude<PhoneStatus, 'unpaired'> {
  if (isActive) {
    return 'active';
  }
  return seenAt === null ? 'camera-off' : 'lost';
}
