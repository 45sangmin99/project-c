import type { Metadata } from 'next';
import { OrganizationList } from '@/components/operator/organization-list';
import { findOrganizations } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '기업' };

export default async function OrganizationsPage() {
  await requireAdmin('/operator/organizations');
  return (
    <main className="container pt-11 pb-18">
      <OrganizationList organizations={await findOrganizations()} />
    </main>
  );
}
