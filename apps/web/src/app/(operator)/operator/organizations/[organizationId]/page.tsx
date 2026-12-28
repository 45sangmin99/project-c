import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrganizationDetail } from '@/components/operator/organization-detail';
import { BackLink, MetaLine } from '@/components/ui/layout';
import { findOrganizations } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '기업 관리' };

export default async function OrganizationPage({
  params,
}: PageProps<'/operator/organizations/[organizationId]'>) {
  const { organizationId } = await params;
  await requireAdmin(`/operator/organizations/${organizationId}`);
  const organizations = await findOrganizations();
  const organization = organizations.find(({ id }) => id === organizationId);
  if (!organization) {
    notFound();
  }
  return (
    <main className="container pt-9 pb-18">
      <BackLink href="/operator/organizations">기업 목록</BackLink>
      <h1 className="title-page mt-2">{organization.name}</h1>
      <div className="mt-2 mb-9">
        <MetaLine>
          <span>담당자 {organization.reviewers.length}명</span>
          <span>시험 {organization.examCount}개</span>
        </MetaLine>
      </div>
      <OrganizationDetail
        key={organization.id}
        organization={organization}
        otherNames={organizations
          .filter(({ id }) => id !== organizationId)
          .map(({ name }) => name)}
      />
    </main>
  );
}
