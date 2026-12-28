import type { AdminOrganization } from '@project-c/contracts';
import { IconAlertCircle, IconPlus } from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { DataTable } from '@/components/ui/data-table';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/layout';
import { findOrganizations } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '기업' };

export default async function OrganizationsPage() {
  await requireAdmin('/operator/organizations');
  const organizations = await findOrganizations();
  return (
    <main className="container pt-11 pb-18">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="title-page">기업</h1>
          <p className="text-reading mt-2">
            기업을 등록하고 그 기업의 시험과 지원자를 볼 담당자를 정합니다.
          </p>
        </div>
        <ButtonLink href="/operator/organizations/new" variant="primary">
          <Icon icon={IconPlus} size={17} />
          기업 등록
        </ButtonLink>
      </div>
      {organizations.length > 0 ? (
        <>
          <p className="text-cell mt-7 mb-2.5 tabular-nums">
            {organizations.length}곳
          </p>
          <DataTable caption="기업">
            <thead>
              <tr>
                <th scope="col">기업</th>
                <th scope="col" className="w-full max-md:hidden">
                  담당자
                </th>
                <th scope="col" className="max-md:hidden">
                  시험
                </th>
                <th scope="col">
                  <span className="visually-hidden">할 일</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {organizations.map((organization) => (
                <OrganizationRow
                  key={organization.id}
                  organization={organization}
                />
              ))}
            </tbody>
          </DataTable>
        </>
      ) : (
        <EmptyState
          title="등록한 기업이 없어요"
          description="기업을 등록하면 담당자가 기업 화면에서 시험과 지원자를 볼 수 있습니다."
        />
      )}
    </main>
  );
}

const MAX_SHOWN_REVIEWERS = 3;

interface OrganizationRowProps {
  readonly organization: AdminOrganization;
}

function OrganizationRow({ organization }: OrganizationRowProps) {
  const { id, name, contact, examCount, reviewers } = organization;
  const href = `/operator/organizations/${id}`;
  const hiddenCount = reviewers.length - MAX_SHOWN_REVIEWERS;
  const reviewerText =
    reviewers.length === 0 ? (
      <Chip icon={IconAlertCircle} tone="warning">
        담당자 없음
      </Chip>
    ) : (
      <span className="whitespace-normal">
        {reviewers
          .slice(0, MAX_SHOWN_REVIEWERS)
          .map((reviewer) => reviewer.name)
          .join(', ')}
        {hiddenCount > 0 && ` 외 ${hiddenCount}명`}
      </span>
    );
  return (
    <tr className="hover:bg-row-hover">
      <td>
        <Link href={href} className="hover:underline">
          <strong>{name}</strong>
        </Link>
        <small className="block text-muted">{contact}</small>
        {/* 좁은 화면에서는 가운데 두 열을 감추고 이름 아래에 보여 준다. */}
        <div className="text-caption mt-1.5 grid justify-items-start gap-1 md:hidden">
          {reviewerText}
          <span>시험 {examCount}개</span>
        </div>
      </td>
      <td className="max-md:hidden">{reviewerText}</td>
      <td className="tabular-nums max-md:hidden">{examCount}개</td>
      <td className="text-end">
        <ButtonLink href={href} size="small" aria-label={`${name} 관리`}>
          관리
        </ButtonLink>
      </td>
    </tr>
  );
}
