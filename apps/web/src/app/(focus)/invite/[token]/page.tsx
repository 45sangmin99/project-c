import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExamFlow } from '@/components/invite/exam-flow';
import { ExamRequirements } from '@/components/invite/exam-requirements';
import { getInvitePhase } from '@/components/invite/invite';
import {
  LoginToPrepare,
  OtherAccount,
} from '@/components/invite/invite-account';
import { InviteConsent } from '@/components/invite/invite-consent';
import { InviteHeader } from '@/components/invite/invite-header';
import { InviteOverview } from '@/components/invite/invite-overview';
import { RecordingNotice } from '@/components/invite/recording-notice';
import { SiteFooter } from '@/components/site-footer';
import { ButtonLink } from '@/components/ui/button';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findInvite } from '@/lib/server/exams';
import { currentUser } from '@/lib/server/identity';
import { createLoginHref } from '@/lib/server/require-login';

type InvitePageProps = PageProps<'/invite/[token]'>;

export async function generateMetadata({
  params,
}: InvitePageProps): Promise<Metadata> {
  const invite = await findInvite((await params).token);
  // 지원자마다 주소가 다른 화면이라 검색 결과에 나오지 않게 한다.
  return invite ? { title: invite.examName, robots: { index: false } } : {};
}

export default async function InvitePage({ params }: InvitePageProps) {
  const invite = await findInvite((await params).token);
  if (!invite) {
    notFound();
  }
  const phase = getInvitePhase(invite);
  const user = await currentUser();
  // 로그인하지 않았으면 내 초대인지 알 수 없다. 로그인한 다음에 다시 본다.
  const isTaken = user !== null && invite.owner === 'other';
  const loginHref = createLoginHref(`/invite/${invite.token}`);
  const prepareHref = `/problems/${invite.problemId}/prepare?invite=${invite.token}`;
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
        {phase === 'open' && isTaken && (
          <OtherAccount
            userName={user.name}
            contact={invite.contact}
            loginHref={loginHref}
          />
        )}
        {phase === 'open' && !isTaken && (
          <RecordingNotice
            company={invite.company}
            retentionDays={invite.retentionDays}
            isProctored={isProctored}
          >
            {!user ? (
              <LoginToPrepare loginHref={loginHref} />
            ) : invite.hasConsented ? (
              <div className="mt-8">
                <p className="mb-4">
                  {user.name} 계정으로 이미 동의했습니다. 이어서 준비할 수
                  있습니다.
                </p>
                <ButtonLink href={prepareHref} variant="primary" size="large">
                  응시 준비로 가기
                </ButtonLink>
              </div>
            ) : (
              <InviteConsent
                inviteToken={invite.token}
                isProctored={invite.isProctored}
                retentionDays={invite.retentionDays}
                prepareHref={prepareHref}
              />
            )}
          </RecordingNotice>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
