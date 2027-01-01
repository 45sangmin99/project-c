import 'server-only';
import {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_SECONDS,
  accessTokenClaimsSchema,
} from '@project-c/contracts';
import { findIdentityUser, type IdentityUser } from '@project-c/database';
import { importJWK, jwtVerify, SignJWT } from 'jose';
import type { IdentityConfig } from './identity-config';
import { toPublicJwk } from './identity-keys';
import { getDatabase } from './identity-storage';

/** 만료가 이보다 적게 남았으면 새로 만든다. API까지 가는 사이에 만료되지 않게 한다. */
const RENEW_BEFORE_SECONDS = 60;

export async function signAccessToken(
  config: IdentityConfig,
  user: IdentityUser,
): Promise<string> {
  const key = await importJWK(config.signingKey, ACCESS_TOKEN_ALGORITHM);
  return new SignJWT({ name: user.name })
    .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM })
    .setSubject(user.id)
    .setIssuer(ACCESS_TOKEN_ISSUER)
    .setAudience(ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
    .sign(key);
}

interface VerifiedToken {
  readonly user: IdentityUser;
  readonly secondsLeft: number;
}

/** 만료됐거나 우리가 서명하지 않은 토큰이면 null이다. DB를 읽지 않는다. */
export async function verifyAccessToken(
  config: IdentityConfig,
  token: string | undefined,
): Promise<VerifiedToken | null> {
  if (!token) {
    return null;
  }
  const key = await importJWK(
    toPublicJwk(config.signingKey),
    ACCESS_TOKEN_ALGORITHM,
  );
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: [ACCESS_TOKEN_ALGORITHM],
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      requiredClaims: ['exp', 'sub'],
    });
    const { sub, name } = accessTokenClaimsSchema.parse(payload);
    return {
      user: { id: sub, name },
      secondsLeft: (payload.exp ?? 0) - Math.floor(Date.now() / 1000),
    };
  } catch {
    return null;
  }
}

export type Renewal =
  /** 지금의 토큰을 그대로 쓴다. 로그인하지 않은 것도 여기에 든다. */
  | { readonly status: 'unchanged' }
  | { readonly status: 'renewed'; readonly token: string }
  /** 로그아웃했거나 로그인 기간이 끝났다. 쿠키를 지운다. */
  | { readonly status: 'ended' };

/** 액세스 토큰이 곧 만료되면 리프레시 토큰을 DB에서 확인하고 새로 만든다. */
export async function renewAccessToken(
  config: IdentityConfig,
  {
    accessToken,
    refreshToken,
  }: {
    readonly accessToken: string | undefined;
    readonly refreshToken: string | undefined;
  },
): Promise<Renewal> {
  const verified = await verifyAccessToken(config, accessToken);
  if (verified && verified.secondsLeft > RENEW_BEFORE_SECONDS) {
    return { status: 'unchanged' };
  }
  if (!refreshToken) {
    return { status: accessToken ? 'ended' : 'unchanged' };
  }
  const user = isRefreshToken(refreshToken)
    ? await findIdentityUser(getDatabase(config), refreshToken)
    : null;
  return user
    ? { status: 'renewed', token: await signAccessToken(config, user) }
    : { status: 'ended' };
}

export function isRefreshToken(token: string): boolean {
  return /^[\w-]{43}$/.test(token);
}
