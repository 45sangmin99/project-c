import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/server/identity';
import { getIdentityConfig } from '@/lib/server/identity-config';
import { FeaturedJobs } from './hiring-board';

export const metadata = { title: '내 홈' };

export default async function PersonalHome() {
  const user = await currentUser();
  if (getIdentityConfig() && !user) redirect('/login');
  return (
    <main className="sphinx-page personal-home container pb-16">
      <h1 className="visually-hidden">내 홈</h1>
      <FeaturedJobs />
    </main>
  );
}
