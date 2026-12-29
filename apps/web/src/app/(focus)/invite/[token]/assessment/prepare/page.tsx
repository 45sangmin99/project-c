import { isGeneratedExam } from '@project-c/contracts';
import { notFound, redirect } from 'next/navigation';
import { AttemptPreparation } from '@/components/attempt/attempt-preparation';
import { BrandBar } from '@/components/brand-bar';
import { getInvitePhase } from '@/components/invite/invite';
import { isExtraMonitorAllowed } from '@/lib/extra-monitor';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findInvite } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata = {
  title: '기업 평가 감독 준비',
  robots: { index: false },
};

export default async function PrepareAssessment({
  params,
}: PageProps<'/invite/[token]/assessment/prepare'>) {
  const { token } = await params;
  const href = '/invite/' + encodeURIComponent(token);
  await requireLogin(href);
  const invite = await findInvite(token);
  if (!invite || !invite.isProctored || !isGeneratedExam(invite.problemId)) {
    notFound();
  }
  if (
    !isProctoringEnabled() ||
    invite.owner !== 'mine' ||
    !invite.hasConsented ||
    getInvitePhase(invite) !== 'open'
  ) {
    redirect(href);
  }
  return (
    <>
      <BrandBar />
      <AttemptPreparation
        problem={{
          id: invite.problemId,
          title: invite.examName,
          timeLimitMinutes: invite.timeLimitMinutes,
        }}
        invite={invite}
        canProctor
        allowsExtraMonitor={isExtraMonitorAllowed()}
        solveHref={href + '/assessment'}
      />
    </>
  );
}
