import { ACCESS_TOKEN_SECONDS } from '@project-c/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { getIdentityConfig } from './lib/server/identity-config';
import { renewAccessToken, type Renewal } from './lib/server/identity-tokens';

/**
 * 화면과 API로 가는 요청의 액세스 토큰이 만료됐으면 새로 만들어 이 요청부터 쓴다. 토큰을 만드는 곳은 여기뿐이다.
 * 로그인했는지에 따라 막지는 않는다. 막는 것은 화면과 API가 각자 한다.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const config = getIdentityConfig();
  if (!config) {
    return NextResponse.next();
  }
  const { accessCookie, sessionCookie, cookieOptions } = config;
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
