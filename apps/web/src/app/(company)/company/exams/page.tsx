import type { Metadata } from 'next';
import { sampleExamDrafts } from '@/app/sample-exam-drafts';
import { ExamOverview } from '@/components/company/exam-overview';
import { EmptyState } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findCompany } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '시험' };

export default async function CompanyExamsPage() {
  await requireLogin('/company/exams');
  const { name, exams, today } = await findCompany();
  return (
    <main className="container pt-[30px] pb-18">
      {name === null ? (
        <EmptyState
          title="속한 기업이 없는 계정이에요"
          description="기업의 담당자로 등록된 계정만 시험과 지원자를 볼 수 있습니다. 다른 계정으로 로그인했는지 확인하거나 운영자에게 등록을 요청해 주세요."
        />
      ) : (
        <ExamOverview
          companyName={name}
          exams={exams}
          drafts={sampleExamDrafts}
          today={today}
          canProctor={isProctoringEnabled()}
        />
      )}
    </main>
  );
}
