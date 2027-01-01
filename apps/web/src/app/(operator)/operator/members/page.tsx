import {
  type AdminMemberQuery,
  adminMemberQuerySchema,
} from '@project-c/contracts';
import type { Metadata } from 'next';
import { MemberFilters } from '@/components/operator/member-filters';
import { MemberTable } from '@/components/operator/member-table';
import { EmptyState } from '@/components/ui/layout';
import { SearchBox } from '@/components/ui/search-box';
import { findMembers, findOrganizations } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '회원' };

const MAX_QUERY_LENGTH = 100;

const { kind, provider, organizationId, status } = adminMemberQuerySchema.shape;

/** 주소를 잘못 고쳐도 오류를 내지 않고 그 조건만 무시한다. */
const searchSchema = adminMemberQuerySchema.extend({
  q: adminMemberQuerySchema.shape.q.catch(''),
  kind: kind.catch(undefined),
  provider: provider.catch(undefined),
  organizationId: organizationId.catch(undefined),
  status: status.catch(undefined),
});

export default async function MembersPage({
  searchParams,
}: PageProps<'/operator/members'>) {
  await requireAdmin('/operator/members');
  const query: AdminMemberQuery = searchSchema.parse(await searchParams);
  const [{ members, hasMore }, organizations] = await Promise.all([
    findMembers(query),
    findOrganizations(),
  ]);
  const { q, ...filter } = query;
  return (
    <main className="container pt-11 pb-18">
      <h1 className="title-page">회원</h1>
      <p className="text-reading mt-2">
        최근에 가입한 순서입니다. 담당자는 기업 화면에서 정합니다.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <MemberFilters query={query} organizations={organizations} />
        <form action="/operator/members" role="search">
          {/* 이름으로 찾아도 고른 조건을 유지한다. */}
          {Object.entries(filter).map(
            ([name, value]) =>
              value && (
                <input key={name} type="hidden" name={name} value={value} />
              ),
          )}
          <SearchBox
            key={q}
            label="이름으로 찾기"
            name="q"
            defaultValue={q}
            maxLength={MAX_QUERY_LENGTH}
          />
        </form>
      </div>
      <p className="text-cell mt-5 mb-2.5 tabular-nums">
        {hasMore
          ? `최근 ${members.length}명만 보여 줍니다. 조건을 더 골라 주세요.`
          : `${members.length}명`}
      </p>
      {members.length > 0 ? (
        <MemberTable members={members} />
      ) : (
        <EmptyState
          title="조건에 맞는 회원이 없어요"
          description="한 번이라도 로그인한 사람만 나옵니다. 조건을 바꾸거나, 먼저 로그인해 달라고 요청해 주세요."
        />
      )}
    </main>
  );
}
