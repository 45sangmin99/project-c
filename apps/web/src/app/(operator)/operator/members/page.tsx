import type { Metadata } from 'next';
import { MemberTable } from '@/components/operator/member-table';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/layout';
import { SearchBox } from '@/components/ui/search-box';
import { findMembers, findOrganizations } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '회원' };

const MAX_QUERY_LENGTH = 100;

export default async function MembersPage({
  searchParams,
}: PageProps<'/operator/members'>) {
  await requireAdmin('/operator/members');
  const { q } = await searchParams;
  const query =
    typeof q === 'string' ? q.trim().slice(0, MAX_QUERY_LENGTH) : '';
  const [{ members, hasMore }, organizations] = await Promise.all([
    findMembers(query),
    findOrganizations(),
  ]);
  return (
    <main className="container pt-11 pb-18">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div>
          <h1 className="title-page">회원</h1>
          <p className="text-reading mt-2">
            최근에 가입한 순서입니다. 담당자로 등록하면 그 기업의 지원자 기록과
            영상을 볼 수 있습니다.
          </p>
        </div>
        <form action="/operator/members" role="search">
          <SearchBox
            key={query}
            label="이름으로 찾기"
            name="q"
            defaultValue={query}
            maxLength={MAX_QUERY_LENGTH}
          />
        </form>
      </div>
      <div className="mt-7">
        {members.length > 0 ? (
          <MemberTable members={members} organizations={organizations} />
        ) : (
          <EmptyState
            title="찾는 회원이 없어요"
            description="한 번이라도 로그인한 사람만 나옵니다. 이름을 확인하거나, 먼저 로그인해 달라고 요청해 주세요."
          />
        )}
      </div>
      <div className="text-cell mt-5 flex flex-wrap gap-x-5 gap-y-2">
        {hasMore && (
          <p>최근 {members.length}명만 보여 줍니다. 이름으로 찾아 주세요.</p>
        )}
        {query && <TextLink href="/operator/members">전체 회원 보기</TextLink>}
      </div>
    </main>
  );
}
