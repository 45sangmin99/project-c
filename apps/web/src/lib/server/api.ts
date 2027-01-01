import 'server-only';
import { cookies } from 'next/headers';
import { getIdentityConfig } from './identity-config';
import { hasMemberCookie, trialCookieName } from './trial-cookie';

const LOCAL_API_ORIGIN = 'http://127.0.0.1:4000';
const TIMEOUT_MS = 10_000;

/** 회원과 체험의 인증 수단을 한 요청에 섞지 않는다. */
export async function fetchApi(path: string): Promise<Response> {
  const config = getIdentityConfig();
  const isTrial = path.startsWith('/v1/attempts/trial/');
  const jar = config || isTrial ? await cookies() : undefined;
  let name = config?.accessCookie;
  if (isTrial && jar) {
    if (hasMemberCookie(jar)) {
      return new Response(null, { status: 403 });
    }
    name = trialCookieName(
      config?.cookieOptions.secure ?? jar.has(trialCookieName(true)),
    );
  }
  const token = name && jar?.get(name)?.value;
  const origin = process.env.API_ORIGIN ?? LOCAL_API_ORIGIN;
  return fetch(`${origin}/api${path}`, {
    cache: 'no-store',
    headers: token ? { cookie: `${name}=${token}` } : {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}
