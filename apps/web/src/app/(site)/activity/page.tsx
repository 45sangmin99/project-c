import type { Metadata } from 'next';
import { sampleAttempts } from '@/app/sample-attempts';
import { ActivityOverview } from '@/components/account/activity-overview';
import { AttendanceCalendar } from '@/components/account/attendance-calendar';
import { TrainingPreference } from '@/components/solver/practice/practice-entry';
import { connection } from 'next/server';

export const metadata: Metadata = { title: '내 활동' };

export default async function ActivityPage() {
  await connection();
  return (
    <main className="personal-page container pt-10 pb-18 max-md:pt-8">
      <h1 className="sphinx-title">내 활동</h1>
      <p className="sphinx-lede">
        풀던 문제를 이어서 풀고, 응시 기록과 역량 변화를 확인하세요.
      </p>
      <ActivityOverview initialAttempts={sampleAttempts} />
      <section
        id="my-information"
        aria-labelledby="information-title"
        className="mt-10 scroll-mt-24 border-t border-divider pt-7"
      >
        <h2 id="information-title" className="title-dialog">
          내 정보
        </h2>
        <AttendanceCalendar />
        {process.env.WORKSPACES_ENABLED === 'true' && <TrainingPreference />}
      </section>
    </main>
  );
}
