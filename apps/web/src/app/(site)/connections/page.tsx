import type { Metadata } from 'next';
import { AiConnections } from '@/components/account/ai-connections';
import { ButtonLink } from '@/components/ui/button';
import { BackLink } from '@/components/ui/layout';
import { desktopFor } from '@/lib/server/desktop';
import { currentUser } from '@/lib/server/identity';
import { getIdentityConfig } from '@/lib/server/identity-config';

export const metadata: Metadata = { title: 'AI 계정 연결' };
export const dynamic = 'force-dynamic';

export default async function ConnectionsPage() {
  const user = await currentUser();
  const { providers } = desktopFor(user?.id ?? null);
  return (
    <main className="sphinx-page container min-h-[55vh] py-12">
      <div className="mx-auto max-w-form">
        <BackLink href="/problems">문제 목록</BackLink>
        <h1 className="title-page mt-8">AI 계정 연결</h1>
        {!getIdentityConfig() ? (
          <p className="mt-4 text-body">
            이 서버는 아직 소셜 로그인과 개인 작업 환경을 지원하지 않습니다.
          </p>
        ) : !user ? (
          <ButtonLink
            className="mt-6"
            href="/login?next=/connections"
            variant="primary"
          >
            Sphinx 로그인
          </ButtonLink>
        ) : !providers.length ? (
          <p className="mt-4 text-body">
            아직 계정에 배정된 개인 작업 환경이 없습니다.
          </p>
        ) : (
          <AiConnections owner={user.id} providers={providers} />
        )}
      </div>
    </main>
  );
}
