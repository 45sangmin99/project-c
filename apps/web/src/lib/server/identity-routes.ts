import 'server-only';
import {
  hasTestAdmin,
  TEST_ADMIN_PROFILE,
  type IdentityProfile,
} from '@project-c/database';
import { NextResponse, type NextRequest } from 'next/server';
import {
  canPost,
  getIdentityConfig,
  getReturnPath,
  type IdentityConfig,
  type Provider,
} from './identity-config';
import { toPublicJwk } from './identity-keys';
import {
  beginOAuth,
  describeLoginFailure,
  finishOAuth,
  FLOW_SECONDS,
} from './identity-oauth';
import {
  currentUser,
  getDatabase,
  endSession,
  SESSION_SECONDS,
  startSession,
} from './identity';
import { checkAdmin } from './require-admin';
import {
  canShowTestLogin,
  guestCookieName,
  guestDestination,
  isDevSite,
  isGuest,
} from './dev-access';

const HEADERS = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
};
function empty(status: number) {
  return new NextResponse(null, { status, headers: HEADERS });
}

function redirect(url: URL) {
  return NextResponse.redirect(url, { status: 303, headers: HEADERS });
}

export async function login(
  request: NextRequest,
  provider: Provider,
): Promise<NextResponse> {
  const config = getIdentityConfig();
  const client = config?.clients.find((c) => c.provider === provider);
  if (!config || !client) {
    return empty(404);
  }
  if (!canPost(request.headers, config.origin)) {
    return empty(403);
  }
  const path = getReturnPath(
    config.origin,
    request.nextUrl.searchParams.get('returnTo'),
  );
  const { url, cookie } = await beginOAuth(client, path);
  const response = redirect(url);
  response.cookies.set(config.flowCookie, cookie, {
    ...config.cookieOptions,
    maxAge: FLOW_SECONDS,
  });
  return response;
}

export async function callback(
  request: NextRequest,
  provider: Provider,
): Promise<NextResponse> {
  const config = getIdentityConfig();
  const client = config?.clients.find((c) => c.provider === provider);
  if (!config || !client) {
    return empty(404);
  }
  const cookie = request.cookies.get(config.flowCookie)?.value;
  const failure = redirect(new URL('/login?error=oauth', config.origin));
  failure.cookies.set(config.flowCookie, '', {
    ...config.cookieOptions,
    maxAge: 0,
  });
  if (!cookie) {
    return failure;
  }
  try {
    const { profile, returnTo } = await finishOAuth(
      client,
      request.nextUrl.searchParams,
      cookie,
    );
    return await enter(config, profile, returnTo);
  } catch (error) {
    // 공급자 오류에는 인증 코드와 토큰 등이 포함될 수 있어 이유만 남긴다.
    console.error(
      `${provider} 로그인에 실패했습니다. ${describeLoginFailure(error)}`,
    );
    return failure;
  }
}

/** 로그인을 저장하고 원래 화면으로 보낸다. 액세스 토큰은 그 화면을 열 때 프록시가 만든다. */
async function enter(
  config: IdentityConfig,
  profile: IdentityProfile,
  returnTo: string,
  seconds = SESSION_SECONDS,
): Promise<NextResponse> {
  const session = await startSession(config, profile, seconds);
  const path =
    session === null
      ? '/login?error=suspended'
      : getReturnPath(config.origin, returnTo);
  const response = redirect(new URL(path, config.origin));
  response.cookies.set(config.sessionCookie, session ?? '', {
    ...config.cookieOptions,
    maxAge: session === null ? 0 : seconds,
  });
  // 앞서 로그인한 다른 계정의 토큰이 남아 있으면 만료될 때까지 그 계정으로 보인다.
  for (const name of [
    config.accessCookie,
    config.flowCookie,
    guestCookieName(config),
  ]) {
    response.cookies.set(name, '', { ...config.cookieOptions, maxAge: 0 });
  }
  return response;
}

/** dev에서만 이미 준비된 한 계정에 로그인한다. 클라이언트가 계정이나 권한을 고르지 않는다. */
export async function loginAsTestAdmin(
  request: NextRequest,
): Promise<NextResponse> {
  const config = getIdentityConfig();
  if (!config || !canShowTestLogin(config)) return empty(404);
  if (!canPost(request.headers, config.origin)) return empty(403);
  const failure = () => redirect(new URL('/login?error=test', config.origin));
  try {
    if (!(await hasTestAdmin(getDatabase(config)))) return failure();
    const path = getReturnPath(
      config.origin,
      request.nextUrl.searchParams.get('returnTo'),
    );
    return await enter(
      config,
      TEST_ADMIN_PROFILE,
      path === '/' ? '/operator' : path,
      60 * 60,
    );
  } catch {
    console.error('테스트 관리자 계정 설정을 확인하지 못했습니다.');
    return failure();
  }
}

/** 읽기 전용 표지만 남긴다. 기존 사용자의 액세스 토큰과 갱신 세션은 승계하지 않는다. */
export async function loginAsGuest(
  request: NextRequest,
): Promise<NextResponse> {
  const config = getIdentityConfig();
  if (!config || !isDevSite(config)) {
    return empty(404);
  }
  if (!canPost(request.headers, config.origin)) {
    return empty(403);
  }
  const path = getReturnPath(
    config.origin,
    request.nextUrl.searchParams.get('returnTo'),
  );
  try {
    await endSession(config);
  } catch {
    return redirect(new URL('/login?error=session', config.origin));
  }
  const response = redirect(
    new URL(guestDestination(path, config.origin), config.origin),
  );
  clearMembershipCookies(response, config);
  response.cookies.set(guestCookieName(config), '1', config.cookieOptions);
  return response;
}

function clearMembershipCookies(
  response: NextResponse,
  config: IdentityConfig,
): void {
  for (const name of [
    config.sessionCookie,
    config.accessCookie,
    config.flowCookie,
  ]) {
    response.cookies.set(name, '', { ...config.cookieOptions, maxAge: 0 });
  }
}

/** 소셜 로그인 키 없이 개발할 때 쓰는 계정. 실제 GitHub 번호는 숫자라서 겹치지 않는다. */
const DEV_PROFILES: Readonly<Record<string, IdentityProfile>> = {
  applicant: {
    provider: 'github',
    subject: 'dev:applicant',
    name: '개발용 지원자',
  },
  company: {
    provider: 'github',
    subject: 'dev:company',
    name: '개발용 담당자',
  },
  admin: {
    provider: 'github',
    subject: 'dev:admin',
    name: '개발용 관리자',
  },
};

export async function loginForDevelopment(
  request: NextRequest,
): Promise<NextResponse> {
  const config = getIdentityConfig();
  const params = request.nextUrl.searchParams;
  const role = params.get('as') ?? '';
  if (!config?.hasDevLogin || !Object.hasOwn(DEV_PROFILES, role)) {
    return empty(404);
  }
  // 개발 서버의 같은 포트에서 접속한 루프백 주소로만 돌아간다.
  const host = request.headers.get('host');
  const { hostname, port, protocol } = new URL(config.origin);
  const alias = hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  const aliasHost = port ? alias + ':' + port : alias;
  const origin =
    protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(hostname) &&
    host === aliasHost
      ? 'http://' + aliasHost
      : config.origin;
  if (!canPost(request.headers, origin)) {
    return empty(403);
  }
  return enter(
    { ...config, origin },
    DEV_PROFILES[role],
    params.get('returnTo') ?? '/',
  );
}

/** API가 액세스 토큰의 서명을 확인할 때 받아 가는 공개 키 */
export function jwks(): NextResponse {
  const config = getIdentityConfig();
  return config
    ? NextResponse.json(
        { keys: [toPublicJwk(config.signingKey)] },
        { headers: { 'Cache-Control': 'public, max-age=300' } },
      )
    : empty(404);
}

export async function logout(request: NextRequest): Promise<NextResponse> {
  const config = getIdentityConfig();
  if (!config) {
    return empty(404);
  }
  if (!canPost(request.headers, config.origin)) {
    return empty(403);
  }
  try {
    await endSession(config);
  } catch {
    return empty(503);
  }
  const response = empty(204);
  clearMembershipCookies(response, config);
  response.cookies.set(guestCookieName(config), '', {
    ...config.cookieOptions,
    maxAge: 0,
  });
  return response;
}

/** 메뉴에 운영 화면을 보일지만 정한다. DB에 연결하지 못해도 로그인은 그대로 보여 준다. */
async function canOpenOperator(userId: string): Promise<boolean> {
  try {
    return await checkAdmin(userId);
  } catch {
    console.error('관리자인지 확인하지 못했습니다. DB 연결을 확인하세요.');
    return false;
  }
}

export async function status(): Promise<NextResponse> {
  const config = getIdentityConfig();
  const user = await currentUser();
  return NextResponse.json(
    {
      isEnabled: config !== null,
      ...(!user && config && (await isGuest()) ? { isGuest: true } : {}),
      providers: config?.clients.map((client) => client.provider) ?? [],
      user: user ? { id: user.id, name: user.name } : null,
      isAdmin: user !== null && (await canOpenOperator(user.id)),
    },
    { headers: HEADERS },
  );
}
