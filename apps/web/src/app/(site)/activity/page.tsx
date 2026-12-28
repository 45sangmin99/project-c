import type { Metadata } from 'next';
import { sampleAttempts } from '@/app/sample-attempts';
import { ActivityOverview } from '@/components/account/activity-overview';
import { TrainingPreference } from '@/components/solver/practice/practice-entry';
import { connection } from 'next/server';

export const metadata: Metadata = { title: '내 활동' };

export default async function ActivityPage() {
  await connection();
  return (
    <main className="sphinx-page container pt-12 pb-16 max-md:pt-8">
      <h1 className="sphinx-title">
        <span className="home-highlight">내 활동</span>
      </h1>
      <ActivityOverview initialAttempts={sampleAttempts} />
      {process.env.WORKSPACES_ENABLED === 'true' && <TrainingPreference />}
    </main>
  );
}
