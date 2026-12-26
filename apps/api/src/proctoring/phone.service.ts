import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PhonePairing, PhoneStatus } from '@project-c/contracts';
import { type Database, proctoringSessions } from '@project-c/database';
import { and, eq, gt, isNull, type SQL, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import {
  createAccessToken,
  hashAccessToken,
  isSameHash,
} from './session-access.js';
import { type SessionState, sessionColumns } from './session-state.js';

const PAIRING_LIFETIME_MS = 3 * 60 * 1000;
/** 휴대폰은 1~2초마다 알린다. 몇 번 놓친 것은 끊긴 것으로 보지 않는다. */
const LOST_AFTER_SECONDS = 10;

/** 휴대폰이 조금 전까지 촬영하고 있었는지 */
export const isPhoneActive: SQL<boolean> = sql<boolean>`coalesce(${proctoringSessions.phoneSeenAt} > now() - make_interval(secs => ${LOST_AFTER_SECONDS}), false)`;

export interface ConnectedPhone {
  readonly session: SessionState;
  readonly accessToken: string;
  readonly expiresAt: Date;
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
        ),
      )
      .returning({ id: proctoringSessions.id });
    if (updated.length === 0) {
      throw new ConflictException('이미 끝난 감독입니다.');
    }
    return { token, lifetimeMs: PAIRING_LIFETIME_MS };
  }

  /**
   * 토큰을 지우면서 휴대폰의 권한을 새로 적는다. 쿼리 하나로 처리하므로 동시에 써도 하나만 연결된다.
   * 이전에 연결한 휴대폰의 권한은 이때 사라진다.
   */
  async connect(token: string): Promise<ConnectedPhone> {
    const accessToken = createAccessToken();
    const [connected] = await this.db
      .update(proctoringSessions)
      .set({
        phonePairingHash: null,
        phonePairingExpiresAt: null,
        phoneAccessHash: hashAccessToken(accessToken),
        phoneSeenAt: null,
      })
      .where(
        and(
          eq(proctoringSessions.phonePairingHash, hashAccessToken(token)),
          gt(proctoringSessions.phonePairingExpiresAt, sql`now()`),
          isNull(proctoringSessions.endedAt),
        ),
      )
      .returning({
        ...sessionColumns,
        expiresAt: proctoringSessions.expiresAt,
      });
    if (!connected) {
      throw new NotFoundException();
    }
    const { expiresAt, ...session } = connected;
    return { session, accessToken, expiresAt };
  }

  /** 시작하기 전에만 끊을 수 있다. 시작한 뒤에 끊으면 빈 구간이 기록에서 사라진다. */
  async disconnect(sessionId: string): Promise<void> {
    const updated = await this.db
      .update(proctoringSessions)
      .set({
        phonePairingHash: null,
        phonePairingExpiresAt: null,
        phoneAccessHash: null,
        phoneSeenAt: null,
      })
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          isNull(proctoringSessions.startedAt),
        ),
      )
      .returning({ id: proctoringSessions.id });
    if (updated.length === 0) {
      throw new ConflictException('이미 시작한 감독입니다.');
    }
  }

  async isConnectedPhone(
    sessionId: string,
    accessToken: string | undefined,
  ): Promise<boolean> {
    if (accessToken === undefined) {
      return false;
    }
    const [session] = await this.db
      .select({ phoneAccessHash: proctoringSessions.phoneAccessHash })
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
    return (
      session !== undefined &&
      session.phoneAccessHash !== null &&
      isSameHash(session.phoneAccessHash, hashAccessToken(accessToken))
    );
  }

  /** 다른 휴대폰을 막 연결했을 수 있어, 확인과 수정을 쿼리 하나로 한다. */
  async recordHeartbeat(
    sessionId: string,
    accessToken: string | undefined,
    isActive: boolean,
  ): Promise<SessionState> {
    if (accessToken === undefined) {
      throw new NotFoundException();
    }
    const [session] = await this.db
      .update(proctoringSessions)
      .set({ phoneSeenAt: isActive ? sql`now()` : null })
      .where(
        and(
          eq(proctoringSessions.id, sessionId),
          eq(proctoringSessions.phoneAccessHash, hashAccessToken(accessToken)),
        ),
      )
      .returning(sessionColumns);
    if (!session) {
      throw new NotFoundException();
    }
    return session;
  }

  async findStatus(sessionId: string): Promise<PhoneStatus> {
    const [phone] = await this.db
      .select({
        isPaired: sql<boolean>`${proctoringSessions.phoneAccessHash} is not null`,
        isActive: isPhoneActive,
        seenAt: proctoringSessions.phoneSeenAt,
      })
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
    if (!phone) {
      throw new NotFoundException();
    }
    if (!phone.isPaired) {
      return 'unpaired';
    }
    if (phone.isActive) {
      return 'active';
    }
    return phone.seenAt === null ? 'camera-off' : 'lost';
  }
}
