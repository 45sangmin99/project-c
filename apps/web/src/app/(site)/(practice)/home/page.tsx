import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { SiteFooter } from '@/components/site-footer';
import { listProblems } from '@/lib/practice-catalog';
import { isGuest } from '@/lib/server/dev-access';
import { currentUser } from '@/lib/server/identity';
import { getIdentityConfig } from '@/lib/server/identity-config';
import { HomeOverview } from '../../home/home-agent';
import { PracticeOverview } from '../../home/practice-overview';
import { FeaturedJobs, HiringBoard } from '../../home/hiring-board';

export const metadata = { title: '내 홈' };

export default async function PersonalHome() {
  await connection();
  const user = await currentUser();
  if (user) {
    return <HomeOverview />;
  }
  const guest = await isGuest();
  if (getIdentityConfig() && !guest) {
    redirect('/login');
  }
  const problems = guest
    ? []
    : (await listProblems()).map(({ id, title, client, job, hasFollowUp }) => ({
        id,
        title,
        client,
        job,
        hasFollowUp,
      }));
  return (
    <>
      <main className="sphinx-page personal-home container pb-16">
        <h1 className="visually-hidden">내 홈</h1>
        <FeaturedJobs />
        {!guest && <PracticeOverview owner={null} problems={problems} />}
        <HiringBoard />
      </main>
      <SiteFooter />
    </>
  );
}
