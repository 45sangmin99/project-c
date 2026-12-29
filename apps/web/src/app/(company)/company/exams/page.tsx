import { isGeneratedExam } from '@project-c/contracts';
import type { Metadata } from 'next';
import { getExamResults } from '@/app/exam-results';
import { standardRow } from '@/components/company/assessment/company-list';
import { AssessmentDashboard } from '@/components/company/assessment/dashboard';
import { EmptyState } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findCompany, findAssessments } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '평가 기록' };

export default async function CompanyExamsPage() {
  const user = await requireLogin('/company/exams');
  if (!user)
    return (
      <EmptyState
        title="기업 담당자 로그인이 필요합니다"
        description="소속 기업 계정으로 로그인해 주세요."
      />
    );
  const { name, exams, today } = await findCompany();
  if (!name) {
    return (
      <main className="container pt-8 pb-18">
        <EmptyState
          title="속한 기업이 없는 계정이에요"
          description="기업의 담당자로 등록된 계정만 시험과 지원자를 볼 수 있습니다. 다른 계정으로 로그인했는지 확인하거나 운영자에게 등록을 요청해 주세요."
        />
      </main>
    );
  }
  const standard = exams
    .filter((exam) => !isGeneratedExam(exam.problemId))
    .map((exam) => standardRow(exam, getExamResults(exam)));
  return (
    <AssessmentDashboard
      server={await findAssessments()}
      companyName={name}
      standardExams={standard}
      canProctor={isProctoringEnabled()}
      today={today}
    />
  );
}
