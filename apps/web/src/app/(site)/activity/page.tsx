import type { Metadata } from 'next';
import { sampleAttempts } from '@/app/sample-attempts';
import { ActivityOverview } from '@/components/account/activity-overview';

export const metadata: Metadata = { title: '내 활동' };

export default function ActivityPage() {
  return (
    <main className="sphinx-page container pt-12 pb-16 max-md:pt-8">
      <h1 className="sphinx-title">
        <span className="home-highlight">내 활동</span>
      </h1>
      <ActivityOverview initialAttempts={sampleAttempts} />
    </main>
  );
}
