import 'server-only';
import { cookies } from 'next/headers';
import { getIdentityConfig } from './identity-config';

const LOCAL_API_ORIGIN = 'http://127.0.0.1:4000';
const TIMEOUT_MS = 10_000;

/** 지금 화면을 연 사람의 권한으로 API를 부른다. 다른 쿠키는 보내지 않는다. */
export async function fetchApi(path: string): Promise<Response> {
  const name = getIdentityConfig()?.accessCookie;
  const token = name && (await cookies()).get(name)?.value;
  const origin = process.env.API_ORIGIN ?? LOCAL_API_ORIGIN;
  return fetch(`${origin}/api${path}`, {
    cache: 'no-store',
    headers: token ? { cookie: `${name}=${token}` } : {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}
