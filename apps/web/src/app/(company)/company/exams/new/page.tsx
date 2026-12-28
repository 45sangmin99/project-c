import type { Metadata } from 'next';
import { connection } from 'next/server';
import { sampleCompanyAccount } from '@/app/sample-account';
import { sampleModelOptions } from '@/app/sample-exam-drafts';
import { SAMPLE_TODAY } from '@/app/sample-exams';
import { listProblems } from '@/lib/practice-catalog';
import { ExamForm } from '@/components/company/exam-form';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';

export const metadata: Metadata = { title: '기업 시험 만들기' };

export default async function NewExamPage() {
  await connection();
  return (
    <main className="container pt-[30px] pb-16">
      <ExamForm
        problems={await listProblems()}
        modelOptions={sampleModelOptions}
        userName={sampleCompanyAccount.name}
        today={SAMPLE_TODAY}
        canProctor={isProctoringEnabled()}
      />
    </main>
  );
}
