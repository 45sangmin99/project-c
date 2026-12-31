import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { MusinsaPreview } from '@/components/problems/musinsa-preview';
import { ProblemViewProvider } from '@/components/problems/problem-view';
import { SiteFooter } from '@/components/site-footer';
import { currentUser } from '@/lib/server/identity';
import { completedExamples } from '@/lib/server/replays/assigned';
import { HomeAgent } from '../home/home-agent';

/** 내 홈과 문제 목록을 오갈 때 대화창은 그대로 두고 오른쪽 내용만 교체한다. */
export default async function PracticeLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  await connection();
  const user = await currentUser();
  const panel = <ProblemViewProvider>{children}</ProblemViewProvider>;
  if (!user) {
    return panel;
  }
  return (
    <MusinsaPreview>
      <HomeAgent
        key={user.id}
        examples={await completedExamples(user.id)}
        owner={user.id}
        name={user.name}
        footer={<SiteFooter />}
      >
        {panel}
      </HomeAgent>
    </MusinsaPreview>
  );
}
