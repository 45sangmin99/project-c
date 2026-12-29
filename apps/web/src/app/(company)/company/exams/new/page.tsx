import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findCompany } from '@/lib/server/exams';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '기업 시험 만들기' };

export default async function NewExamPage({
  searchParams,
}: PageProps<'/company/exams/new'>) {
  const { mode, source } = await searchParams;
  const trial = mode === 'trial';
  const user = await requireLogin(
    trial ? '/company/exams/new?mode=trial' : '/company/exams/new',
  );
  if (!user || trial) {
    return (
      <BuilderEntry
        sourceId={typeof source === 'string' ? source : undefined}
      />
    );
  }
  const { organizations } = await findCompany();
  if (!organizations.length) {
    notFound();
  }
  return (
    <BuilderEntry
      canProctor={isProctoringEnabled()}
      organizations={organizations}
    />
  );
}
