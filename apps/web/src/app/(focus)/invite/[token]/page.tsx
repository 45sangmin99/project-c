import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SAMPLE_TODAY } from '@/app/sample-exams';
import { findSampleInvite } from '@/app/sample-invites';
import { ExamFlow } from '@/components/invite/exam-flow';
import { ExamRequirements } from '@/components/invite/exam-requirements';
import { getInvitePhase } from '@/components/invite/invite';
import { InviteHeader } from '@/components/invite/invite-header';
import { InviteOverview } from '@/components/invite/invite-overview';
import { RecordingNotice } from '@/components/invite/recording-notice';
import { SiteFooter } from '@/components/site-footer';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';

type InvitePageProps = PageProps<'/invite/[token]'>;

export async function generateMetadata({
  params,
}: InvitePageProps): Promise<Metadata> {
  const invite = findSampleInvite((await params).token);
  // 지원자마다 주소가 다른 화면이라 검색 결과에 나오지 않게 한다.
  return invite
    ? { title: `${invite.examName} · AI 백준`, robots: { index: false } }
    : {};
}

export default async function InvitePage({ params }: InvitePageProps) {
  const invite = findSampleInvite((await params).token);
  if (!invite) {
    notFound();
  }
  const phase = getInvitePhase(invite, SAMPLE_TODAY);
  const isProctored = invite.isProctored && isProctoringEnabled();
  return (
    <>
      <InviteHeader applicantName={invite.applicantName} />
      <main className="container pt-13 pb-18">
        <InviteOverview invite={invite} phase={phase} />
        {phase === 'open' && (
          <ExamFlow
            timeLimitMinutes={invite.timeLimitMinutes}
            isProctored={isProctored}
          />
        )}
        {(phase === 'open' || phase === 'upcoming') && (
          <ExamRequirements isProctored={isProctored} />
        )}
        {phase === 'open' && (
          <RecordingNotice
            company={invite.company}
            retentionDays={invite.retentionDays}
            isProctored={isProctored}
            prepareHref={`/problems/${invite.problemId}/prepare?invite=${invite.token}`}
          />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
