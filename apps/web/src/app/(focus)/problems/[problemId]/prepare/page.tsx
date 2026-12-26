import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { SAMPLE_TODAY } from '@/app/sample-exams';
import { findSampleInvite } from '@/app/sample-invites';
import { getProblem } from '@/lib/practice-catalog';
import { AttemptPreparation } from '@/components/attempt/attempt-preparation';
import { BrandBar } from '@/components/brand-bar';
import { getInvitePhase } from '@/components/invite/invite';

export const metadata: Metadata = { title: '응시 준비 · AI 백준' };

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
  // 초대 API가 생기면 동의한 기록이 있는지 서버에서 확인한다.
  const { invite: token } = await searchParams;
  const invite =
    typeof token === 'string' ? findSampleInvite(token) : undefined;
  const isInvited =
    invite?.problemId === problemId &&
    getInvitePhase(invite, SAMPLE_TODAY) === 'open';
  return (
    <>
      <BrandBar />
      <AttemptPreparation
        problem={problem}
        invite={
          isInvited
            ? { href: `/invite/${invite.token}`, examName: invite.examName }
            : undefined
        }
      />
    </>
  );
}
