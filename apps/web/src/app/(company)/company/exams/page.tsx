import type { Metadata } from 'next';
import { connection } from 'next/server';
import { sampleCompanyAccount } from '@/app/sample-account';
import { sampleExamDrafts } from '@/app/sample-exam-drafts';
import { SAMPLE_TODAY, sampleExams } from '@/app/sample-exams';
import { ExamOverview } from '@/components/company/exam-overview';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';

export const metadata: Metadata = { title: '시험' };

export default async function CompanyExamsPage() {
  await connection();
  return (
    <main className="container pt-[30px] pb-18">
      <ExamOverview
        companyName={sampleCompanyAccount.note}
        exams={sampleExams.filter(({ state }) => state !== 'draft')}
        drafts={sampleExamDrafts}
        today={SAMPLE_TODAY}
        canProctor={isProctoringEnabled()}
      />
    </main>
  );
}
