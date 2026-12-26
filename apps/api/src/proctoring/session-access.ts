import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { BlockList } from 'node:net';
import { parseCookie } from 'cookie';
import type { CookieOptions, Request } from 'express';

const COOKIE_PREFIX = 'proctoring_';
const PHONE_COOKIE_PREFIX = 'proctoring_phone_';

const loopback = new BlockList();
loopback.addSubnet('127.0.0.0', 8);
loopback.addAddress('::1', 'ipv6');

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

function readCookie(request: Request, name: string): string | undefined {
  return parseCookie(request.headers.cookie ?? '')[name];
}

/**
 * 담당자 로그인이 생기기 전까지 이 컴퓨터에서 연 화면만 담당자로 본다.
 * 임시 HTTPS 주소(cloudflared)를 거친 요청에는 접속한 사람의 주소가 붙으므로 거절된다.
 */
export function isFromThisComputer(request: Request): boolean {
  const forwarded = request.headers['x-forwarded-for'];
  const addresses = [
    request.socket.remoteAddress ?? '',
    ...[forwarded ?? []].flat().flatMap((value) => value.split(',')),
  ];
  return (
    request.headers['cf-connecting-ip'] === undefined &&
    addresses.every((address) => isLoopback(address.trim()))
  );
}

function isLoopback(address: string): boolean {
  const ipv4 = address.replace(/^::ffff:/, '');
  return (
    loopback.check(ipv4, 'ipv4') ||
    (address.includes(':') && loopback.check(address, 'ipv6'))
  );
}
