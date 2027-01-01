import 'server-only';
import { cookies } from 'next/headers';
import type { IdentityConfig } from './identity-config';
import { getIdentityConfig } from './identity-config';

// dev는 배포 빌드에서도 NODE_ENV가 production이다. 요청의 Host로 환경을 결정하지 않는다.
const DEV_ORIGIN = 'https://sphinxjudge.duckdns.org';

export function canShowTestLogin(config: IdentityConfig): boolean {
  return (
    config.origin === DEV_ORIGIN &&
    config.storage.kind === 'postgres' &&
    process.env.API_ORIGIN === 'http://api:4000'
  );
}

export function isDevSite(config: IdentityConfig): boolean {
  return (
    canShowTestLogin(config) ||
    (!!config.hasDevLogin &&
      /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(
        config.origin,
      ))
  );
}

export function guestCookieName(config: IdentityConfig): string {
  return config.cookieOptions.secure ? '__Host-sphinx-guest' : 'sphinx-guest';
}

/** 이 표시는 화면을 읽기 전용으로만 바꾼다. 회원 세션이나 API 토큰으로 쓸 수 없다. */
export async function isGuest(): Promise<boolean> {
  const jar = await cookies();
  const config = getIdentityConfig();
  return (
    !!config &&
    isDevSite(config) &&
    jar.get(guestCookieName(config))?.value === '1'
  );
}

export function isBrowsePath(pathname: string): boolean {
  return (
    [
      '/',
      '/login',
      '/home',
      '/guide',
      '/privacy',
      '/community',
      '/problems',
    ].includes(pathname) ||
    /^\/problems\/[\w-]+$/.test(pathname) ||
    /^\/community\/(?!new$|draft-)[\w-]+$/.test(pathname)
  );
}

export function guestDestination(path: string, origin: string): string {
  const url = new URL(path, origin);
  return url.origin === origin &&
    !['/', '/login'].includes(url.pathname) &&
    isBrowsePath(url.pathname)
    ? url.pathname + url.search + url.hash
    : '/problems';
}
