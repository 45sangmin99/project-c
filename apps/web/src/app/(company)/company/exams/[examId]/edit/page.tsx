import type { Metadata } from 'next';
import { sampleCompanyAccount } from '@/app/sample-account';
import { sampleExamDrafts, sampleModelOptions } from '@/app/sample-exam-drafts';
import { SAMPLE_TODAY } from '@/app/sample-exams';
import { sampleProblems } from '@/app/sample-problems';
import { DraftEditor } from '@/components/company/draft-editor';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';

export const metadata: Metadata = { title: '기업 시험 만들기 · AI 백준' };

export default async function EditExamPage({
  params,
}: PageProps<'/company/exams/[examId]/edit'>) {
  const { examId } = await params;
  return (
    <main className="container pt-[30px] pb-16">
      <DraftEditor
        key={examId}
        draftId={examId}
        savedDraft={sampleExamDrafts.find(({ id }) => id === examId) ?? null}
        problems={sampleProblems}
        modelOptions={sampleModelOptions}
        userName={sampleCompanyAccount.name}
        today={SAMPLE_TODAY}
        canProctor={isProctoringEnabled()}
      />
    </main>
  );
}
