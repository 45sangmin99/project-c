import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import {
  canPost,
  getIdentityConfig,
  getReturnPath,
  type Provider,
} from './identity-config';
import { beginOAuth, finishOAuth, FLOW_SECONDS } from './identity-oauth';
import {
  currentUser,
  endSession,
  SESSION_SECONDS,
  startSession,
} from './identity';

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
    const response = redirect(
      new URL(getReturnPath(config.origin, returnTo), config.origin),
    );
    const session = await startSession(config, profile);
    response.cookies.set(config.flowCookie, '', {
      ...config.cookieOptions,
      maxAge: 0,
    });
    response.cookies.set(config.sessionCookie, session, {
      ...config.cookieOptions,
      maxAge: SESSION_SECONDS,
    });
    return response;
  } catch {
    // 공급자 오류에는 인증 코드와 토큰 등이 포함될 수 있다.
    return failure;
  }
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
  response.cookies.set(config.sessionCookie, '', {
    ...config.cookieOptions,
    maxAge: 0,
  });
  response.cookies.set(config.flowCookie, '', {
    ...config.cookieOptions,
    maxAge: 0,
  });
  return response;
}

export async function status(): Promise<NextResponse> {
  const providers = getIdentityConfig()?.clients.map((c) => c.provider) ?? [];
  try {
    const user = await currentUser();
    return NextResponse.json(
      { providers, user: user ? { id: user.id, name: user.name } : null },
      { headers: HEADERS },
    );
  } catch {
    return NextResponse.json(
      { providers, user: null },
      { status: 503, headers: HEADERS },
    );
  }
}
