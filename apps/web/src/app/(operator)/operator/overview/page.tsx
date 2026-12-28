import type { Metadata } from 'next';
import { StatTiles, type Stat } from '@/components/ui/stat-tiles';
import { findOverview } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '현황' };

function count(label: string, value: number, unit: string): Stat {
  return { label, value: `${value.toLocaleString('ko-KR')}${unit}` };
}

export default async function OverviewPage() {
  await requireAdmin('/operator/overview');
  const overview = await findOverview();
  const { applicants } = overview;
  return (
    <main className="container pt-11 pb-18">
      <h1 className="title-page">현황</h1>
      <div className="mt-7 grid gap-9">
        <StatSection
          title="회원과 기업"
          stats={[
            count('전체 회원', overview.memberCount, '명'),
            count('최근 7일 가입', overview.newMemberCount, '명'),
            count('기업', overview.organizationCount, '곳'),
            count('담당자', overview.reviewerCount, '명'),
          ]}
        />
        <StatSection
          title="시험"
          stats={[
            count('전체 시험', overview.examCount, '개'),
            count('지금 응시할 수 있는 시험', overview.openExamCount, '개'),
          ]}
        />
        <StatSection
          title="기업 시험의 응시"
          stats={[
            count('응시 전', applicants.notStarted, '명'),
            count('응시 중', applicants.inProgress, '명'),
            count('완료', applicants.completed, '명'),
          ]}
        />
      </div>
    </main>
  );
}

interface StatSectionProps {
  readonly title: string;
  readonly stats: readonly Stat[];
}

function StatSection({ title, stats }: StatSectionProps) {
  return (
    <section>
      <h2 className="title-section mb-3.5">{title}</h2>
      <StatTiles stats={stats} />
    </section>
  );
}
