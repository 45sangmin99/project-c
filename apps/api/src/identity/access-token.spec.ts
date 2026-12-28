import { randomUUID } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import {
  ACCESS_COOKIE_SUFFIX,
  ACCESS_TOKEN_ALGORITHM,
  SECURE_COOKIE_PREFIX,
} from '@project-c/contracts';
import type { Request } from 'express';
import { generateKeyPair, SignJWT } from 'jose';
import { expect, test } from 'vitest';
import { AccessTokenVerifier } from './access-token.js';
import { signToken, testKeys, toAccessCookie } from './members.fixture.js';

const verifier = new AccessTokenVerifier(testKeys);
const sub = randomUUID();

const withCookie = (cookie?: string) => ({ headers: { cookie } }) as Request;
const findUser = (token: string) =>
  verifier.findUser(withCookie(toAccessCookie(token)));

test('웹이 서명한 토큰의 회원을 찾고, HTTPS에서 쓰는 쿠키 이름도 읽는다', async () => {
  const token = await signToken({ sub });
  expect(await findUser(token)).toEqual({ id: sub });
  const secure = `${SECURE_COOKIE_PREFIX}${ACCESS_COOKIE_SUFFIX}=${token}`;
  expect(await verifier.findUser(withCookie(secure))).toEqual({ id: sub });
});

test('토큰이 없거나 만료됐거나 우리 것이 아니면 로그인하지 않은 것으로 본다', async () => {
  const other = await generateKeyPair(ACCESS_TOKEN_ALGORITHM);
  const valid = await signToken({ sub });
  const [header, , signature] = valid.split('.');
  const forged = Buffer.from(
    JSON.stringify({ sub: randomUUID(), name: '다른 사람', exp: 9e9 }),
  ).toString('base64url');
  const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${forged}.`;
  const symmetric = await new SignJWT({ sub, name: '' })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('15m')
    .sign(new Uint8Array(32));

  expect(await verifier.findUser(withCookie())).toBeNull();
  for (const token of [
    '',
    '토큰이 아닌 값',
    await signToken({ sub }, { expiresAt: new Date(Date.now() - 1000) }),
    await signToken({ sub }, { key: other.privateKey }),
    await signToken({ sub, aud: 'other' }),
    await signToken({ sub, iss: 'other' }),
    await signToken({ sub: '회원 ID가 아닌 값' }),
    await signToken({}),
    `${header}.${forged}.${signature}`,
    unsigned,
    symmetric,
  ]) {
    expect(await findUser(token), token).toBeNull();
  }
});

test('공개 키를 받지 못하면 로그인이 풀린 것으로 보지 않고 503으로 실패한다', async () => {
  const offline = new AccessTokenVerifier(() =>
    Promise.reject(new TypeError('fetch failed')),
  );
  const request = withCookie(toAccessCookie(await signToken({ sub })));
  await expect(offline.findUser(request)).rejects.toThrow(
    ServiceUnavailableException,
  );
});
