import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { AttemptPreparation } from '@/components/attempt/attempt-preparation';
import { BrandBar } from '@/components/brand-bar';
import { getInvitePhase } from '@/components/invite/invite';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { findInvite } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '응시 준비' };

export default async function PreparePage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/prepare'>) {
  const { problemId } = await params;
  const problem = await getProblem(problemId);
  if (!problem) {
    notFound();
  }
  if (problem.practice) {
    redirect(`/problems/${problem.id}`);
  }
  const { invite: token } = await searchParams;
  const path = `/problems/${problem.id}/prepare`;
  await requireLogin(
    typeof token === 'string'
      ? `${path}?${new URLSearchParams({ invite: token })}`
      : path,
  );
  const invite = typeof token === 'string' ? await findInvite(token) : null;
  if (typeof token === 'string' && invite?.problemId !== problemId) {
    notFound();
  }
  // 내 초대가 아니거나, 동의하지 않았거나, 기간이 아니면 초대 화면에서 이유를 보여 준다.
  if (invite && !(invite.hasConsented && getInvitePhase(invite) === 'open')) {
    redirect(`/invite/${invite.token}`);
  }
  return (
    <>
      <BrandBar />
      <AttemptPreparation
        problem={problem}
        canProctor={isProctoringEnabled()}
        invite={invite ?? undefined}
      />
    </>
  );
}
