import type { Metadata } from 'next';
import { sampleCompanyAccount } from '@/app/sample-account';
import { sampleExamDrafts, sampleModelOptions } from '@/app/sample-exam-drafts';
import { SAMPLE_TODAY } from '@/app/sample-exams';
import { listProblems } from '@/lib/practice-catalog';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';
import { DraftEditor } from '@/components/company/draft-editor';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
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
  return (
    <main className="container pt-8 pb-16">
      <DraftEditor
        key={examId}
        draftId={examId}
        savedDraft={sampleExamDrafts.find(({ id }) => id === examId) ?? null}
        problems={await listProblems()}
        modelOptions={sampleModelOptions}
        userName={sampleCompanyAccount.name}
        today={SAMPLE_TODAY}
        canProctor={isProctoringEnabled()}
      />
    </main>
  );
}
