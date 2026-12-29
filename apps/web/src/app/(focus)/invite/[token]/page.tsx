import { isGeneratedExam } from '@project-c/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExamFlow } from '@/components/invite/exam-flow';
import { ExamRequirements } from '@/components/invite/exam-requirements';
import { getInvitePhase } from '@/components/invite/invite';
import {
  LoginToPrepare,
  OtherAccount,
} from '@/components/invite/invite-account';
import { ConsentWithdrawal } from '@/components/invite/consent-withdrawal';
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
  const generated = isGeneratedExam(invite.problemId);
  const prepareHref = `/invite/${encodeURIComponent(invite.token)}/assessment${invite.isProctored ? '/prepare' : ''}`;
  const isProctored = invite.isProctored && isProctoringEnabled();
  return (
    <>
      <InviteHeader applicantName={invite.applicantName} />
      <main className="container pt-13 pb-18">
        <InviteOverview invite={invite} phase={phase} />
        {phase === 'open' && !generated && (
          <ExamFlow
            timeLimitMinutes={invite.timeLimitMinutes}
            isProctored={isProctored}
          />
        )}
        {!generated && (phase === 'open' || phase === 'upcoming') && (
          <ExamRequirements isProctored={isProctored} />
        )}
        {phase === 'open' && generated && (
          <p className="mt-6 rounded-panel bg-soft p-4 text-reading">
            자료를 검토해 답안을 작성하고, 제출 후 확인 질문에 직접 답합니다.{' '}
            {invite.isProctored
              ? '혼자 있는 방에서 응시하세요. 화면 공유와 웹캠·마이크, 휴대폰 연결과 본인 확인을 마치고 시작하세요. 감독은 제출 후 확인 질문까지 이어집니다.'
              : invite.state === 'in-progress'
                ? '동의한 계정으로 이어서 응시할 수 있습니다.'
                : '다음 화면에서 응시 시작을 누르면 시간이 흐릅니다.'}{' '}
            AI 대화와 작업 기록, 답변은 서버에 저장됩니다.
          </p>
        )}
        {phase === 'open' && isTaken && (
          <OtherAccount
            userName={user.name}
            contact={invite.contact}
            loginHref={loginHref}
          />
        )}
        {phase === 'open' &&
          generated &&
          invite.isProctored &&
          !isProctored && (
            <p role="alert" className="mt-4 text-caution-ink">
              시험 감독을 사용할 수 없습니다. 담당자에게 문의해 주세요.
            </p>
          )}
        {phase === 'open' && !generated && (
          <p role="status">
            이 초대에는 온라인 응시 환경이 연결되지 않았습니다.
          </p>
        )}
        {phase === 'open' &&
          generated &&
          !isTaken &&
          !(generated && invite.isProctored && !isProctored) && (
            <RecordingNotice
              company={invite.company}
              contact={invite.contact}
              retentionDays={invite.retentionDays}
              isProctored={isProctored}
              hasConsentForm={user !== null && !invite.hasConsented}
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
                  company={invite.company}
                  contact={invite.contact}
                  isProctored={invite.isProctored}
                  retentionDays={invite.retentionDays}
                  prepareHref={prepareHref}
                />
              )}
            </RecordingNotice>
          )}
        {invite.owner === 'mine' && !invite.hasWithdrawn && (
          <ConsentWithdrawal
            inviteToken={invite.token}
            company={invite.company}
            isInProgress={invite.state === 'in-progress'}
          />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
