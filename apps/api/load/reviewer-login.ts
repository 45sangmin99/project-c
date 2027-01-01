import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import {
  ACCESS_COOKIE_SUFFIX,
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  LOCAL_COOKIE_PREFIX,
} from '@project-c/contracts';
import {
  type Database,
  examInvites,
  exams,
  identityUsers,
  memberships,
  organizations,
} from '@project-c/database';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const { publicKey, privateKey } = await generateKeyPair(ACCESS_TOKEN_ALGORITHM);

/** 웹 대신 공개 키를 내주는 서버. API의 WEB_ORIGIN으로 쓴다. */
export async function startKeyServer(port: number): Promise<Server> {
  const body = JSON.stringify({
    keys: [{ ...(await exportJWK(publicKey)), alg: ACCESS_TOKEN_ALGORITHM }],
  });
  const server = createServer((_, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(body);
  });
  await new Promise<void>((resolve) => {
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}

/** 이 초대들을 모두 볼 수 있는 담당자를 만들고 로그인한 쿠키를 돌려준다. */
export async function createReviewer(
  db: Database,
  inviteTokens: readonly string[],
): Promise<string> {
  const [{ id: userId }] = await db
    .insert(identityUsers)
    .values({
      provider: 'github',
      subject: `load-${randomUUID()}`,
      name: 'load',
    })
    .returning({ id: identityUsers.id });
  const [{ id: organizationId }] = await db
    .insert(organizations)
    .values({ name: 'load', contact: 'load' })
    .returning({ id: organizations.id });
  await db.insert(memberships).values({ organizationId, userId });
  const [{ id: examId }] = await db
    .insert(exams)
    .values({
      organizationId,
      name: 'load',
      problemId: 'load',
      problemTitle: 'load',
      timeLimitMinutes: 90,
      isProctored: true,
      startsOn: '2026-01-01',
      endsOn: '2099-12-31',
      weights: {},
      retentionDays: 90,
    })
    .returning({ id: exams.id });
  await db
    .insert(examInvites)
    .values(
      inviteTokens.map((token) => ({ examId, token, applicantName: token })),
    );
  const accessToken = await new SignJWT({ name: 'load' })
    .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM })
    .setSubject(userId)
    .setIssuer(ACCESS_TOKEN_ISSUER)
    .setAudience(ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(privateKey);
  return `${LOCAL_COOKIE_PREFIX}${ACCESS_COOKIE_SUFFIX}=${accessToken}`;
}
