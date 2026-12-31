import { MusinsaPreview } from '@/components/problems/musinsa-preview';
import { completedExamples } from '@/lib/server/replays/assigned';
import { SiteFooter } from '@/components/site-footer';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/server/identity';
import { getIdentityConfig } from '@/lib/server/identity-config';
import { HomeAgent } from './home-agent';
import { listProblems } from '@/lib/practice-catalog';
import { PracticeOverview } from './practice-overview';
import { FeaturedJobs, HiringBoard } from './hiring-board';

export const metadata = { title: '내 홈' };

export default async function PersonalHome() {
  // 인증 설정은 배포 시 주입되므로 빌드 중 비로그인 홈을 고정하지 않는다.
  await connection();
  const user = await currentUser();
  if (getIdentityConfig() && !user) redirect('/login');
  if (user)
    return (
      <MusinsaPreview>
        <HomeAgent
          examples={await completedExamples(user.id)}
          owner={user.id}
          name={user.name}
          footer={<SiteFooter />}
        />
      </MusinsaPreview>
    );
  const problems = (await listProblems()).map(
    ({ id, title, client, job, hasFollowUp }) => ({
      id,
      title,
      client,
      job,
      hasFollowUp,
    }),
  );
  return (
    <MusinsaPreview>
      <main className="sphinx-page personal-home container pb-16">
        <h1 className="visually-hidden">내 홈</h1>
        <FeaturedJobs />
        <PracticeOverview owner={null} problems={problems} />
        <HiringBoard />
      </main>
      <SiteFooter />
    </MusinsaPreview>
  );
}
