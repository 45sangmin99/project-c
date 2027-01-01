import 'server-only';
import { hasTestAdmin, isAdmin, TEST_ADMIN_ID } from '@project-c/database';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getDatabase } from './identity';
import { getIdentityConfig } from './identity-config';
import { canShowTestLogin } from './dev-access';
import { requireLogin } from './require-login';

/** 한 번 그리는 동안 레이아웃과 페이지가 함께 물어도 DB는 한 번만 읽는다. */
export const checkAdmin = cache(async (userId: string): Promise<boolean> => {
  const config = getIdentityConfig();
  if (!config) return false;
  if (canShowTestLogin(config) && userId === TEST_ADMIN_ID) {
    return hasTestAdmin(getDatabase(config));
  }
  return isAdmin(getDatabase(config), userId);
});

/**
 * 관리자가 아니면 화면이 있는지도 알리지 않는다. 로그인을 켜지 않은 서버에서도 열 수 없다.
 * 토큰에 넣은 역할은 관리자에서 빠져도 만료될 때까지 남으므로 화면을 열 때마다 DB에서 확인한다.
 * 화면을 옮길 때 레이아웃은 다시 그리지 않으므로 페이지마다 부른다. 자료를 넘기는 레이아웃에서도 부른다.
 */
export async function requireAdmin(
  returnTo: string,
): Promise<{ isTest: boolean }> {
  const user = await requireLogin(returnTo);
  if (!user || !(await checkAdmin(user.id))) {
    notFound();
  }
  return { isTest: user.id === TEST_ADMIN_ID };
}
