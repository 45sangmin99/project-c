import type { AdminMemberDetail } from '@project-c/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { MemberSuspension } from '@/components/operator/member-suspension';
import { MemberChips } from '@/components/operator/member-table';
import { PROVIDER_NAMES } from '@/components/operator/provider-names';
import { ReviewStateChip } from '@/components/operator/review-state-chip';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { BackLink } from '@/components/ui/layout';
import { ListRow } from '@/components/ui/list-row';
import { formatKoreanTime } from '@/lib/korean-time';
import { findMember } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '회원 상세' };

export default async function MemberPage({
  params,
}: PageProps<'/operator/members/[memberId]'>) {
  const { memberId } = await params;
  await requireAdmin(`/operator/members/${memberId}`);
  const member = await findMember(memberId);
  if (!member) {
    notFound();
  }
  const { id, name, provider, joinedAt, organizations } = member;
  return (
    <main className="container pt-9 pb-18">
      <BackLink href="/operator/members">회원 목록</BackLink>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="title-page">{name}</h1>
        <MemberChips member={member} />
      </div>
      <div className="mt-8 grid max-w-[820px] gap-12">
        <dl className="divide-y divide-line-row border-t border-b border-t-ink border-b-line-row">
          <Fact name="로그인">{PROVIDER_NAMES[provider]}</Fact>
          <Fact name="가입">
            {joinedAt ? formatKoreanTime(joinedAt) : '기록 없음'}
          </Fact>
          <Fact name="회원 ID">
            <span className="font-mono text-[0.875rem] wrap-anywhere">
              {id}
            </span>
          </Fact>
          <Fact name="담당하는 기업">
            {organizations.length > 0 ? (
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {organizations.map((organization) => (
                  <li key={organization.id}>
                    <TextLink
                      href={`/operator/organizations/${organization.id}`}
                    >
                      {organization.name}
                    </TextLink>
                  </li>
                ))}
              </ul>
            ) : (
              '없음'
            )}
          </Fact>
        </dl>
        <AuthoredProblems member={member} />
        <MemberSuspension member={member} />
      </div>
    </main>
  );
}

interface FactProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Fact({ name, children }: FactProps) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-4 py-3">
      <dt className="text-muted">{name}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}

interface AuthoredProblemsProps {
  readonly member: AdminMemberDetail;
}

function AuthoredProblems({
  member: { problems, draftCount },
}: AuthoredProblemsProps) {
  return (
    <section aria-labelledby="member-problems">
      <h2 id="member-problems" className="title-section mb-2">
        출제한 문제 {problems.length}개
      </h2>
      {problems.length === 0 && <p>공개를 신청한 문제가 없습니다.</p>}
      {problems.map(({ id, title, state, requestedAt }) => (
        <ListRow
          key={id}
          title={title}
          details={[`${formatKoreanTime(requestedAt)} 신청`]}
        >
          <ReviewStateChip state={state} />
          <ButtonLink
            size="small"
            href={`/operator/reviews/${id}`}
            aria-label={`${title} 내용 보기`}
          >
            내용 보기
          </ButtonLink>
        </ListRow>
      ))}
      {draftCount > 0 && (
        <p className="text-cell mt-3">
          작성 중인 문제가 {draftCount}개 더 있습니다. 신청하기 전에는 내용을 볼
          수 없습니다.
        </p>
      )}
    </section>
  );
}
