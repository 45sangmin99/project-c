import type { Metadata } from 'next';
import { AiConnections } from '@/components/account/ai-connections';
import { ButtonLink } from '@/components/ui/button';
import { BackLink } from '@/components/ui/layout';
import { desktopFor } from '@/lib/server/desktop';
import { currentUser } from '@/lib/server/identity';
import { getIdentityConfig } from '@/lib/server/identity-config';

export const metadata: Metadata = { title: 'AI 도구 연결' };
export const dynamic = 'force-dynamic';

export default async function ConnectionsPage() {
  const user = await currentUser();
  const { providers } = desktopFor(user?.id ?? null);
  return (
    <main className="personal-page container pt-10 pb-18 max-md:pt-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="sphinx-title">AI 도구 연결</h1>
        <BackLink href="/problems">문제 목록</BackLink>
      </div>
      <p className="sphinx-lede">
        문제를 풀 때 사용할 AI 도구에 본인 계정을 연결하세요.
      </p>
      <div className="mt-9 max-md:mt-6">
        {!getIdentityConfig() ? (
          <p className="rounded-panel bg-soft p-6 text-body">
            이 서버는 아직 소셜 로그인과 개인 작업 환경을 지원하지 않습니다.
          </p>
        ) : !user ? (
          <ButtonLink href="/login?next=/connections" variant="primary">
            Sphinx 로그인
          </ButtonLink>
        ) : !providers.length ? (
          <p className="rounded-panel bg-soft p-6 text-body">
            아직 계정에 배정된 개인 작업 환경이 없습니다.
          </p>
        ) : (
          <AiConnections owner={user.id} providers={providers} />
        )}
      </div>
    </main>
  );
}
