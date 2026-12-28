import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AttemptBoard } from '@/components/proctoring/monitor/attempt-board';
import { ReviewerGate } from '@/components/proctoring/reviewer/reviewer-gate';
import { BackLink, MetaLine } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findCompanyExam } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '응시 현황' };

export default async function MonitorPage({
  params,
}: PageProps<'/company/exams/[examId]/monitor'>) {
  const { examId } = await params;
  await requireLogin(`/company/exams/${examId}/monitor`);
  const exam = await findCompanyExam(examId);
  if (
    !exam?.isProctored ||
    exam.applicants.length === 0 ||
    exam.timeLimitMinutes === null ||
    !isProctoringEnabled()
  ) {
    notFound();
  }
  return (
    <main className="container pt-[30px] pb-18">
      <BackLink href="/company/exams">시험 목록</BackLink>
      <div className="mt-2.5 border-b border-line pb-5">
        <h1 className="title-studio mb-[5px]">응시 현황</h1>
        <MetaLine>
          <span>{exam.name}</span>
          <span>{exam.problemTitle}</span>
          <span>{exam.timeLimitMinutes}분</span>
        </MetaLine>
      </div>
      <ReviewerGate>
        <AttemptBoard
          examId={exam.id}
          timeLimitMinutes={exam.timeLimitMinutes}
          applicants={exam.applicants.flatMap(
            ({ id, name, state, inviteToken }) =>
              inviteToken === null ? [] : { id, name, state, inviteToken },
          )}
        />
      </ReviewerGate>
    </main>
  );
}
