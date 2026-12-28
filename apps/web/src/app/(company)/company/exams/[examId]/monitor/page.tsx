import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findSampleExam } from '@/app/sample-exams';
import { AttemptBoard } from '@/components/proctoring/monitor/attempt-board';
import { ReviewerGate } from '@/components/proctoring/reviewer/reviewer-gate';
import { BackLink, MetaLine } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';

export const metadata: Metadata = { title: '응시 현황' };

export default async function MonitorPage({
  params,
}: PageProps<'/company/exams/[examId]/monitor'>) {
  const exam = findSampleExam((await params).examId);
  if (
    !exam?.isProctored ||
    exam.applicants.length === 0 ||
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
          applicants={exam.applicants.map(({ id, name, state }) => ({
            id,
            name,
            state,
            // 초대 API가 생기면 서버가 발급한 토큰을 쓴다.
            inviteToken: `${exam.id}-${id}`,
          }))}
        />
      </ReviewerGate>
    </main>
  );
}
