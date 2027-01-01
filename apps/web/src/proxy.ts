import { ACCESS_TOKEN_SECONDS } from '@project-c/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  guestCookieName,
  isBrowsePath,
  isDevSite,
} from './lib/server/dev-access';
import { canPost, getIdentityConfig } from './lib/server/identity-config';
import { hasMemberCookie, trialCookieName } from './lib/server/trial-cookie';
import { renewAccessToken, type Renewal } from './lib/server/identity-tokens';

const trialId = z.uuid();

function deny(): NextResponse {
  return new NextResponse(null, {
    status: 403,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** API_ORIGIN은 독립 실행 빌드를 배포한 뒤에 정해질 수 있다. */
function relay(request: NextRequest): NextResponse {
  const origin = process.env.API_ORIGIN;
  if (!origin) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  return NextResponse.rewrite(new URL(pathname + search, origin));
}

/**
 * 화면과 API로 가는 요청의 액세스 토큰이 만료됐으면 새로 만들어 이 요청부터 쓴다. 토큰을 만드는 곳은 여기뿐이다.
 * 게스트는 공개 화면만 보여 준다. 회원 권한은 화면과 API가 각자 확인한다.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const config = getIdentityConfig();
  const { pathname, searchParams } = request.nextUrl;
  const trialApi = /^\/api\/v1\/attempts\/trial(?:\/|$)/.test(pathname);
  const trialPage =
    /^\/problems\/[\w-]+\/(?:solve|review)$/.test(pathname) &&
    searchParams.has('trial');
  const socketId = /^\/ws\/v1\/attempts\/([^/]+)$/.exec(pathname)?.[1];
  const trialCookie = trialCookieName(
    config?.cookieOptions.secure ?? request.nextUrl.protocol === 'https:',
  );
  const hasTrial = request.cookies.has(trialCookie);
  const hasMember =
    (trialApi || trialPage || !!socketId) && hasMemberCookie(request.cookies);
  if (trialApi || trialPage) {
    if (hasMember) return deny();
    const read = request.method === 'GET' || request.method === 'HEAD';
    if (trialPage) {
      if (
        !read ||
        !hasTrial ||
        !trialId.safeParse(searchParams.get('trial')).success ||
        searchParams.getAll('trial').length !== 1 ||
        [...searchParams.keys()].some(
          (name) => name !== 'trial' && name !== '_rsc',
        )
      )
        return deny();
      const response = NextResponse.next();
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }
    if (
      !read &&
      (request.method !== 'POST' ||
        !canPost(request.headers, config?.origin ?? request.nextUrl.origin) ||
        request.headers.get('x-sphinx-trial') !== '1' ||
        request.headers.get('content-type')?.split(';')[0] !==
          'application/json')
    )
      return deny();
    if (
      !hasTrial &&
      !(
        (read && /^\/api\/v1\/attempts\/trial\/info\/[\w-]+$/.test(pathname)) ||
        (request.method === 'POST' &&
          pathname === '/api/v1/attempts/trial/session')
      )
    )
      return deny();
    return relay(request);
  }
  if (socketId && hasTrial && !hasMember) {
    if (
      request.method !== 'GET' ||
      !trialId.safeParse(socketId).success ||
      request.headers.get('upgrade')?.toLowerCase() !== 'websocket' ||
      request.headers.get('origin') !==
        (config?.origin ?? request.nextUrl.origin)
    )
      return deny();
    return relay(request);
  }
  if (!config) {
    return NextResponse.next();
  }
  const { accessCookie, sessionCookie, cookieOptions } = config;
  if (
    isDevSite(config) &&
    request.cookies.get(guestCookieName(config))?.value === '1'
  ) {
    const { pathname, search } = request.nextUrl;
    // 로그인·로그아웃 경로는 matcher에서 제외한다. 게스트에게는 회원 쿠키를 재발급하지 않는다.
    if (
      !['GET', 'HEAD'].includes(request.method) ||
      pathname.startsWith('/ws/')
    ) {
      return new NextResponse(null, {
        status: 403,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (pathname.startsWith('/api/')) {
      if (
        pathname !== '/api/auth/status' &&
        !/^\/api\/practice-problems(?:\/[\w-]+)?$/.test(pathname)
      ) {
        return new NextResponse(null, {
          status: 403,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    } else if (!isBrowsePath(pathname)) {
      const login = new URL('/login', config.origin);
      login.searchParams.set('next', pathname + search);
      return NextResponse.redirect(login, {
        status: 303,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    request.cookies.delete(accessCookie);
    request.cookies.delete(sessionCookie);
    return NextResponse.next({ request: { headers: request.headers } });
  }
  let renewal: Renewal;
  try {
    renewal = await renewAccessToken(config, {
      accessToken: request.cookies.get(accessCookie)?.value,
      refreshToken: request.cookies.get(sessionCookie)?.value,
    });
  } catch {
    // DB에 연결하지 못했다. 쿠키를 남겨 두고 다음 요청에서 다시 만든다.
    console.error('로그인을 연장하지 못했습니다. DB 연결을 확인하세요.');
    return NextResponse.next();
  }
  if (renewal.status === 'unchanged') {
    return NextResponse.next();
  }
  if (renewal.status === 'renewed') {
    request.cookies.set(accessCookie, renewal.token);
  } else {
    request.cookies.delete(accessCookie);
    request.cookies.delete(sessionCookie);
  }
  const response = NextResponse.next({ request: { headers: request.headers } });
  if (renewal.status === 'renewed') {
    response.cookies.set(accessCookie, renewal.token, {
      ...cookieOptions,
      maxAge: ACCESS_TOKEN_SECONDS,
    });
  } else {
    response.cookies.set(accessCookie, '', { ...cookieOptions, maxAge: 0 });
    response.cookies.set(sessionCookie, '', { ...cookieOptions, maxAge: 0 });
  }
  return response;
}

export const config = {
  // 로그인과 로그아웃은 쿠키를 직접 바꾸므로 뺀다. 여기서도 바꾸면 로그아웃한 쿠키를 되살릴 수 있다.
  matcher: [
    '/((?!_next/|api/auth/login|api/auth/callback|api/auth/logout|api/auth/jwks|api/health|api/storage|.*\\.(?:css|js|mjs|woff2|png|jpg|webp|svg|ico|txt|wasm|onnx|mp4|webm)$).*)',
  ],
};
