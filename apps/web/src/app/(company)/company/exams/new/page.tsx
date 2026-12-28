import type { Metadata } from 'next';
import { sampleModelOptions } from '@/app/sample-exam-drafts';
import { SAMPLE_TODAY } from '@/app/sample-exams';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';
import { ExamForm } from '@/components/company/exam-form';
import { listProblems } from '@/lib/practice-catalog';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '기업 시험 만들기' };

export default async function NewExamPage({
  searchParams,
}: PageProps<'/company/exams/new'>) {
  const { mode, source } = await searchParams;
  const company = mode === 'company';
  const user = await requireLogin(
    company ? '/company/exams/new?mode=company' : '/company/exams/new',
  );
  if (!user || !company) {
    return (
      <BuilderEntry
        sourceId={typeof source === 'string' ? source : undefined}
      />
    );
  }
  return (
    <main className="container pt-8 pb-16">
      <ExamForm
        problems={await listProblems()}
        modelOptions={sampleModelOptions}
        userName={user.name}
        today={SAMPLE_TODAY}
        canProctor={isProctoringEnabled()}
      />
    </main>
  );
}
