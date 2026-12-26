import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { parseCookie } from 'cookie';
import type { CookieOptions, Request } from 'express';

const COOKIE_PREFIX = 'proctoring_';
const PHONE_COOKIE_PREFIX = 'proctoring_phone_';

export function createAccessToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashAccessToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isSameHash(left: string, right: string): boolean {
  return (
    left.length === right.length &&
    timingSafeEqual(Buffer.from(left), Buffer.from(right))
  );
}

export function getAccessCookieName(sessionId: string): string {
  return `${COOKIE_PREFIX}${sessionId}`;
}

export function getPhoneCookieName(sessionId: string): string {
  return `${PHONE_COOKIE_PREFIX}${sessionId}`;
}

/** 보관 기간보다 넉넉하게 잡는다. 권한이 남았는지는 서버가 요청마다 확인한다. */
export const accessCookieOptions: CookieOptions = {
  path: '/api/proctoring',
  httpOnly: true,
  // Chrome은 http://localhost에서도 받는다.
  secure: true,
  sameSite: 'strict',
  maxAge: 100 * 24 * 60 * 60 * 1000,
};

export function readAccessToken(
  request: Request,
  sessionId: string,
): string | undefined {
  return readCookie(request, getAccessCookieName(sessionId));
}

export function readPhoneToken(
  request: Request,
  sessionId: string,
): string | undefined {
  return readCookie(request, getPhoneCookieName(sessionId));
}

export function readCookie(request: Request, name: string): string | undefined {
  return parseCookie(request.headers.cookie ?? '')[name];
}
