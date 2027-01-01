import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { ProblemViewProvider } from '@/components/problems/problem-view';
import { SiteFooter } from '@/components/site-footer';
import { isGuest } from '@/lib/server/dev-access';
import { currentUser } from '@/lib/server/identity';
import { completedExamples } from '@/lib/server/replays/assigned';
import { getPracticeGuide } from '@/components/problems/practice-exams';
import { getProblem } from '@/lib/practice-catalog';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { PracticeLinks } from '@/components/solver/practice/practice-links';
import { HomeAgent } from '../home/home-agent';

/** 내 홈, 문제 목록, 문제 상세를 오갈 때 대화창은 그대로 두고 오른쪽 내용만 교체한다. */
export default async function PracticeLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  await connection();
  const user = await currentUser();
  const panel = <ProblemViewProvider>{children}</ProblemViewProvider>;
  const content = user ? (
    <HomeAgent
      key={user.id}
      examples={await completedExamples(user.id)}
      owner={user.id}
      name={user.name}
      footer={<SiteFooter />}
    >
      {panel}
    </HomeAgent>
  ) : (
    panel
  );
  if (await isGuest()) return content;
  const problem = await getProblem('musinsa');
  if (!problem?.practice) return content;
  const guide = getPracticeGuide(problem.id, problem.practice);
  if (!guide) return content;
  const publication = problem.practice.publication;
  return (
    <PracticeLinks
      entry={{
        problemId: problem.id,
        versionId: publication?.versionId,
        canProctor: isProctoringEnabled(),
        workspace: await usesWorkspace(problem.id, publication),
        guide,
      }}
    >
      {content}
    </PracticeLinks>
  );
}
