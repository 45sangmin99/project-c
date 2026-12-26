import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/layout';
import { sampleAccount, sampleAlerts } from './sample-account';

export default function NotFound() {
  return (
    <>
      <SiteHeader account={sampleAccount} alerts={sampleAlerts} />
      <main className="container py-10">
        <EmptyState
          title="페이지를 찾을 수 없어요"
          description="주소가 바뀌었거나 아직 만들지 않은 페이지입니다."
          action={<ButtonLink href="/problems">문제 보러 가기</ButtonLink>}
        />
      </main>
      <SiteFooter />
    </>
  );
}
