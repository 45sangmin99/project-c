import { isGeneratedExam } from '@project-c/contracts';
import type { Metadata } from 'next';
import { getSampleResults } from '@/app/sample-applicant-results';
import { standardRow } from '@/components/company/assessment/company-list';
import { AssessmentDashboard } from '@/components/company/assessment/dashboard';
import { EmptyState } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findCompany, findAssessments } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '평가 기록' };

export default async function CompanyExamsPage({
  searchParams,
}: PageProps<'/company/exams'>) {
  const { mode } = await searchParams;
  const trial = mode === 'trial';
  const user = await requireLogin(
    trial ? '/company/exams?mode=trial' : '/company/exams',
  );
  // 모의 평가에서는 기업 API를 호출하거나 실제 초대 정보를 읽지 않는다.
  if (!user || trial) {
    return <AssessmentDashboard />;
  }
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
    .map((exam) => standardRow(exam, getSampleResults(exam)));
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
