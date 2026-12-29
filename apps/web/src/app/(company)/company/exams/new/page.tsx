import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findCompany } from '@/lib/server/exams';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '기업 시험 만들기' };

export default async function NewExamPage() {
  if (!(await requireLogin('/company/exams/new'))) notFound();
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
