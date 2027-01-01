import type { Metadata } from 'next';
import { AuthPanel } from '@/components/account/auth-panel';
import { SocialLogin } from '@/components/account/social-login';
import { getIdentityConfig, getReturnPath } from '@/lib/server/identity-config';
import { isDevSite, isGuest, canShowTestLogin } from '@/lib/server/dev-access';
import { BrandBar } from '@/components/brand-bar';

export const metadata: Metadata = { title: '로그인' };

/** 마치면 응시로 이어지는 화면 */
const EXAM_PATH = /^\/(invite\/|problems\/[\w-]+\/(prepare|solve)([?#]|$))/;
/** 주소를 정리할 때만 쓴다. */
const ANY_ORIGIN = 'http://localhost';

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next, error } = await searchParams;
  const config = getIdentityConfig();
  // 다른 사이트로 보내는 주소가 들어와도 따라가지 않는다.
  const nextHref = getReturnPath(
    config?.origin ?? ANY_ORIGIN,
    typeof next === 'string' ? next : null,
  );
  const isPreparing = EXAM_PATH.test(nextHref);
  return (
    <>
      <BrandBar />
      <main className="container pt-18 pb-18 max-md:pt-[34px]">
        {config ? (
          <SocialLogin
            providers={config.clients.map((client) => client.provider)}
            hasDevLogin={config.hasDevLogin}
            showGuestLogin={isDevSite(config)}
            showTestLogin={canShowTestLogin(config)}
            isGuest={await isGuest()}
            nextHref={nextHref}
            error={
              error === 'oauth' ||
              error === 'suspended' ||
              error === 'test' ||
              error === 'session'
                ? error
                : null
            }
            isPreparing={isPreparing}
          />
        ) : (
          <AuthPanel nextHref={nextHref} isPreparing={isPreparing} />
        )}
      </main>
    </>
  );
}
