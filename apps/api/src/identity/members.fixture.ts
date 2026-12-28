import { randomUUID } from 'node:crypto';
import {
  ACCESS_COOKIE_SUFFIX,
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  CONSENT_NOTICE_VERSION,
  getRequiredConsents,
  LOCAL_COOKIE_PREFIX,
} from '@project-c/contracts';
import {
  type Database,
  examConsents,
  examInvites,
  exams,
  identityUsers,
  memberships,
  organizations,
} from '@project-c/database';
import { sql } from 'drizzle-orm';
import type { PgInsertValue } from 'drizzle-orm/pg-core';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWTPayload,
} from 'jose';

const { publicKey, privateKey } = await generateKeyPair(ACCESS_TOKEN_ALGORITHM);

/** ACCESS_TOKEN_KEYS 대신 넣으면 웹 없이도 signToken으로 만든 토큰을 확인한다. */
export const testKeys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(publicKey)), alg: ACCESS_TOKEN_ALGORITHM }],
});

export function signToken(
  claims: JWTPayload,
  { key = privateKey, expiresAt = '15m' }: SignOptions = {},
): Promise<string> {
  return new SignJWT({
    iss: ACCESS_TOKEN_ISSUER,
    aud: ACCESS_TOKEN_AUDIENCE,
    name: '테스터',
    ...claims,
  })
    .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(key);
}

interface SignOptions {
  readonly key?: CryptoKey;
  readonly expiresAt?: string | Date;
}

export const toAccessCookie = (token: string): string =>
  `${LOCAL_COOKIE_PREFIX}${ACCESS_COOKIE_SUFFIX}=${token}`;

export interface Member {
  readonly id: string;
  /** 로그인한 브라우저의 쿠키 */
  readonly cookie: string;
}

export async function createMember(db: Database): Promise<Member> {
  const [{ id }] = await db
    .insert(identityUsers)
    .values({
      provider: 'github',
      subject: `test-${randomUUID()}`,
      name: '테스터',
    })
    .returning({ id: identityUsers.id });
  return { id, cookie: toAccessCookie(await signToken({ sub: id })) };
}

export type ExamChanges = Partial<
  Omit<PgInsertValue<typeof exams>, 'organizationId' | 'isProctored'>
> & {
  readonly organizationId?: string;
  readonly isProctored?: boolean;
};

/** 오늘 응시할 수 있는 시험 */
export async function createExamRow(
  db: Database,
  changes: ExamChanges = {},
): Promise<{ readonly id: string; readonly organizationId: string }> {
  const organizationId =
    changes.organizationId ??
    (
      await db
        .insert(organizations)
        .values({ name: '테스트 기업', contact: 'test@example.com' })
        .returning({ id: organizations.id })
    )[0].id;
  const [{ id }] = await db
    .insert(exams)
    .values({
      name: '테스트 시험',
      problemId: '1003',
      problemTitle: '중복 주문을 걸러 매출 집계하기',
      timeLimitMinutes: 90,
      isProctored: true,
      startsOn: sql`current_date - 2`,
      endsOn: sql`current_date + 2`,
      weights: { 설계: 100 },
      retentionDays: 90,
      ...changes,
      organizationId,
    })
    .returning({ id: exams.id });
  return { id, organizationId };
}

/** 이 회원에게 묶이고 동의까지 마친 초대의 토큰. 회원이 없으면 아직 아무도 열지 않은 초대다. */
export async function createInvite(
  db: Database,
  member: Member | null,
  changes: ExamChanges = {},
): Promise<string> {
  const { id: examId } = await createExamRow(db, changes);
  const token = `test-${randomUUID()}`;
  const [{ id: inviteId }] = await db
    .insert(examInvites)
    .values({
      examId,
      token,
      applicantName: '지원자',
      ...(member && { userId: member.id, claimedAt: sql`now()` }),
    })
    .returning({ id: examInvites.id });
  if (member) {
    await db.insert(examConsents).values(
      getRequiredConsents(changes.isProctored ?? true).map((kind) => ({
        inviteId,
        userId: member.id,
        kind,
        noticeVersion: CONSENT_NOTICE_VERSION,
      })),
    );
  }
  return token;
}

export interface Reviewer extends Member {
  readonly organizationId: string;
  readonly examId: string;
}

/** 기업 하나에 속한 담당자. registerInvite로 넣은 초대만 볼 수 있다. */
export async function createReviewer(db: Database): Promise<Reviewer> {
  const member = await createMember(db);
  const { id: examId, organizationId } = await createExamRow(db);
  await db.insert(memberships).values({ organizationId, userId: member.id });
  return { ...member, organizationId, examId };
}

/** 감독 세션을 직접 만드는 테스트에서 쓴다. 이 담당자의 기업이 보낸 초대로 만든다. */
export async function registerInvite(
  db: Database,
  { examId }: Reviewer,
  token: string,
): Promise<void> {
  await db
    .insert(examInvites)
    .values({ examId, token, applicantName: '지원자' })
    .onConflictDoNothing();
}
