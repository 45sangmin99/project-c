import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findAssessments, findCompany } from '@/lib/server/exams';
import { z } from 'zod';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '기업 시험 만들기' };

export default async function EditExamPage({
  params,
}: PageProps<'/company/exams/[examId]/edit'>) {
  const { examId } = await params;
  await requireLogin(`/company/exams/${examId}/edit`);
  if (examId.startsWith('local-')) {
    return <BuilderEntry draftId={examId} />;
  }
  if (z.uuid().safeParse(examId).success) {
    const [data, company] = await Promise.all([
      findAssessments(examId),
      findCompany(),
    ]);
    return (
      <BuilderEntry
        draftId={examId}
        data={data}
        canProctor={isProctoringEnabled()}
        organizations={company.organizations}
      />
    );
  }
  notFound();
}
