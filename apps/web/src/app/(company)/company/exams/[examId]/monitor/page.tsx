import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  findReturn,
  listOrigins,
  toSearchParams,
} from '@/components/company/return-path';
import { AttemptBoard } from '@/components/proctoring/monitor/attempt-board';
import { ReviewerGate } from '@/components/proctoring/reviewer/reviewer-gate';
import { BackLink, MetaLine } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findCompanyExam } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '감독 현황판' };

export default async function MonitorPage({
  params,
  searchParams,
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
  const search = toSearchParams(await searchParams);
  if (!search.has('tab')) {
    search.set('tab', exam.state);
  }
  const back = findReturn(search, exam.id, exam.opening);
  return (
    <main className="container pt-8 pb-18">
      <BackLink href={back.href}>{back.label}</BackLink>
      <div className="mt-2.5 border-b border-line pb-5">
        <h1 className="title-page mb-1">감독 현황판</h1>
        <MetaLine>
          <span>{exam.name}</span>
          <span>{exam.problemTitle}</span>
          <span>{exam.timeLimitMinutes}분</span>
        </MetaLine>
      </div>
      <ReviewerGate>
        <AttemptBoard
          examId={exam.id}
          origins={listOrigins(search)}
          timeLimitMinutes={exam.timeLimitMinutes}
          applicants={exam.applicants.flatMap(
            ({ id, name, state, inviteToken, hasWithdrawn }) =>
              inviteToken === null || hasWithdrawn
                ? []
                : { id, name, state, inviteToken },
          )}
        />
      </ReviewerGate>
    </main>
  );
}
