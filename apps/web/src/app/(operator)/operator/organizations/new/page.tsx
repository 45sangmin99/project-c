import type { Metadata } from 'next';
import { OrganizationForm } from '@/components/operator/organization-form';
import { BackLink } from '@/components/ui/layout';
import { findOrganizations } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '기업 등록' };

export default async function NewOrganizationPage() {
  await requireAdmin('/operator/organizations/new');
  const organizations = await findOrganizations();
  return (
    <main className="container pt-9 pb-18">
      <BackLink href="/operator/organizations">기업 목록</BackLink>
      <h1 className="title-page mt-2 mb-9">기업 등록</h1>
      <OrganizationForm otherNames={organizations.map(({ name }) => name)} />
    </main>
  );
}
