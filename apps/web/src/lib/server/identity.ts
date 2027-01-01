import 'server-only';
import { cookies } from 'next/headers';
import {
  issueIdentitySession,
  revokeIdentitySession,
  type IdentityProfile,
  type IdentityUser,
} from '@project-c/database';
import { getIdentityConfig, type IdentityConfig } from './identity-config';

import { getDatabase } from './identity-storage';
import { guestCookieName, isDevSite } from './dev-access';
import { isRefreshToken, verifyAccessToken } from './identity-tokens';
export { getDatabase };

/** 로그인을 유지하는 기간. 리프레시 토큰의 수명이다. */
export const SESSION_SECONDS = 60 * 60 * 24 * 14;

async function readSessionToken(config: IdentityConfig) {
  const value = (await cookies()).get(config.sessionCookie)?.value;
  return value && isRefreshToken(value) ? value : undefined;
}

/** 액세스 토큰만 보고 DB는 읽지 않는다. 만료된 토큰은 프록시가 먼저 새로 만들어 둔다. */
export async function currentUser(): Promise<IdentityUser | null> {
  const config = getIdentityConfig();
  if (!config) {
    return null;
  }
  const jar = await cookies();
  if (isDevSite(config) && jar.get(guestCookieName(config))?.value === '1') {
    return null;
  }
  const token = jar.get(config.accessCookie)?.value;
  return (await verifyAccessToken(config, token))?.user ?? null;
}

/** 이용이 정지된 회원이면 null이다. */
export async function startSession(
  config: IdentityConfig,
  profile: IdentityProfile,
  seconds = SESSION_SECONDS,
): Promise<string | null> {
  const previousToken = await readSessionToken(config);
  return issueIdentitySession(getDatabase(config), {
    profile,
    previousToken,
    expiresAt: new Date(Date.now() + seconds * 1000),
  });
}

export async function endSession(config: IdentityConfig): Promise<void> {
  const token = await readSessionToken(config);
  if (token) {
    await revokeIdentitySession(getDatabase(config), token);
  }
}
