import 'server-only';
import type { IdentityUser } from '@project-c/database';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { currentUser } from './identity';
import { getIdentityConfig } from './identity-config';

/**
 * 로그인하지 않았으면 로그인한 다음 returnTo로 돌아오게 한다.
 * 로그인을 켜지 않은 서버에서는 막지 않고 null을 돌려준다. 그 서버의 연습은 브라우저에만 남는다.
 */
export async function requireLogin(
  returnTo: string,
): Promise<IdentityUser | null> {
  // 빌드할 때는 로그인 설정이 없다. 그때 미리 만든 화면이 배포한 서버에서 그대로 쓰이지 않게 한다.
  await connection();
  if (!getIdentityConfig()) {
    return null;
  }
  return (await currentUser()) ?? redirect(createLoginHref(returnTo));
}

export function createLoginHref(returnTo: string): string {
  return `/login?${new URLSearchParams({ next: returnTo })}`;
}
