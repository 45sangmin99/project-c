import type { Metadata } from 'next';
import { AuthPanel } from '@/components/account/auth-panel';
import { BrandBar } from '@/components/brand-bar';

export const metadata: Metadata = { title: '로그인 · AI 백준' };

const PREPARE_PATH = /^\/problems\/\w+\/prepare$/;

/** 다른 사이트로 보내는 주소가 들어와도 따라가지 않도록 아는 경로만 받는다. */
function findPrepareHref(next: unknown): string | null {
  return typeof next === 'string' && PREPARE_PATH.test(next) ? next : null;
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next } = await searchParams;
  const prepareHref = findPrepareHref(next);
  return (
    <>
      <BrandBar />
      <main className="container pt-18 pb-18 max-md:pt-[34px]">
        <AuthPanel
          nextHref={prepareHref ?? '/'}
          isPreparing={prepareHref !== null}
        />
      </main>
    </>
  );
}
