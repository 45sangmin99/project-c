import {
  ACCESS_COOKIE_SUFFIX,
  LOCAL_COOKIE_PREFIX,
  SECURE_COOKIE_PREFIX,
} from '@project-c/contracts';

/** API와 동일하게 다른 환경에서 남은 회원 쿠키도 체험 권한보다 우선한다. */
export function hasMemberCookie(jar: { has(name: string): boolean }): boolean {
  return [SECURE_COOKIE_PREFIX, LOCAL_COOKIE_PREFIX].some(
    (prefix) =>
      jar.has(prefix + ACCESS_COOKIE_SUFFIX) || jar.has(prefix + 'session'),
  );
}

export function trialCookieName(secure: boolean): string {
  return (secure ? SECURE_COOKIE_PREFIX : LOCAL_COOKIE_PREFIX) + 'trial';
}
