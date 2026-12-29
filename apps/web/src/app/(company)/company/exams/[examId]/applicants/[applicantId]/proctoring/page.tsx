import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AttemptStatus } from '@/components/attempt/attempt-status';
import type { CompanyExam } from '@/components/company/exam';
import { findReturn, toSearchParams } from '@/components/company/return-path';
import { RecordingReview } from '@/components/proctoring/recording-review';
import { ReviewerGate } from '@/components/proctoring/reviewer/reviewer-gate';
import { BackLink, MetaLine } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findCompanyExam } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

type ProctoringPageProps =
  PageProps<'/company/exams/[examId]/applicants/[applicantId]/proctoring'>;

async function findEntry(params: ProctoringPageProps['params']) {
  const { examId, applicantId } = await params;
  await requireLogin(
    `/company/exams/${examId}/applicants/${applicantId}/proctoring`,
  );
  const exam: CompanyExam | null | undefined = await findCompanyExam(examId);
  const applicant = exam?.applicants.find(({ id }) => id === applicantId);
  if (
    !exam?.isProctored ||
    !applicant ||
    applicant.inviteToken === null ||
    applicant.hasWithdrawn ||
    !isProctoringEnabled()
  ) {
    return null;
  }
  return { exam, applicant, inviteToken: applicant.inviteToken };
}

export async function generateMetadata({
  params,
}: ProctoringPageProps): Promise<Metadata> {
  const entry = await findEntry(params);
  return entry ? { title: `${entry.applicant.name} 감독 기록` } : {};
}

/** 담당자가 지원자 한 명의 영상과 의심 장면을 본다. 응시 중이면 실시간으로 본다. */
export default async function ProctoringPage({
  params,
  searchParams,
}: ProctoringPageProps) {
  const entry = await findEntry(params);
  if (!entry) {
    notFound();
  }
  const { exam, applicant, inviteToken } = entry;
  const back = findReturn(
    toSearchParams(await searchParams),
    exam.id,
    exam.opening,
  );
  return (
    <main className="container pt-8 pb-18">
      <BackLink href={back.href}>{back.label}</BackLink>
      <h1 className="title-page mt-2.5 mb-1">{applicant.name} 감독 기록</h1>
      <MetaLine>
        <span>{exam.name}</span>
        <span>{exam.problemTitle}</span>
        <span>
          <AttemptStatus state={applicant.state} />
        </span>
      </MetaLine>
      <ReviewerGate>
        <RecordingReview inviteToken={inviteToken} />
      </ReviewerGate>
    </main>
  );
}
