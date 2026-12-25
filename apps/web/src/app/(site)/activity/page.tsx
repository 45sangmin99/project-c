import type { Metadata } from 'next';
import { sampleAttempts } from '@/app/sample-attempts';
import { ActivityOverview } from '@/components/account/activity-overview';

export const metadata: Metadata = { title: '내 활동 · AI 백준' };

export default function ActivityPage() {
  return (
    <main className="container pt-11 pb-18">
      <h1 className="title-page">내 활동</h1>
      <ActivityOverview initialAttempts={sampleAttempts} />
    </main>
  );
}
