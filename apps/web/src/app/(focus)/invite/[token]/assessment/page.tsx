import { isGeneratedExam } from '@project-c/contracts';
import { notFound, redirect } from 'next/navigation';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findInvite } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';
import { ServerExam } from '@/components/company/trial/server-exam';

export const metadata = { title: '기업 평가 응시', robots: { index: false } };

export default async function Page({
  params,
}: PageProps<'/invite/[token]/assessment'>) {
  const { token } = await params;
  const href = '/invite/' + encodeURIComponent(token);
  await requireLogin(href);
  const invite = await findInvite(token);
  if (!invite || !isGeneratedExam(invite.problemId)) {
    notFound();
  }
  if (
    (invite.isProctored && !isProctoringEnabled()) ||
    !invite.hasConsented ||
    invite.owner !== 'mine' ||
    invite.state === 'completed'
  ) {
    redirect(href);
  }
  return (
    <ServerExam
      token={token}
      requiredExam={
        invite.isProctored
          ? {
              problemId: invite.problemId,
              prepareHref: href + '/assessment/prepare',
            }
          : undefined
      }
      name={invite.examName}
      minutes={invite.timeLimitMinutes}
      resume={invite.state === 'in-progress'}
    />
  );
}
