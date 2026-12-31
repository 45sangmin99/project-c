import {
  IconBuilding,
  IconUserCheck,
  IconUserPlus,
  IconUsers,
} from '@tabler/icons-react';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui/icon';
import { findOverview } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '현황' };

export default async function OverviewPage() {
  await requireAdmin('/operator/overview');
  const overview = await findOverview();
  const { applicants, examCount, openExamCount } = overview;
  const people = [
    {
      label: '전체 회원',
      count: overview.memberCount,
      unit: '명',
      icon: IconUsers,
    },
    {
      label: '최근 7일 가입',
      count: overview.newMemberCount,
      unit: '명',
      icon: IconUserPlus,
    },
    {
      label: '등록 기업',
      count: overview.organizationCount,
      unit: '곳',
      icon: IconBuilding,
    },
    {
      label: '기업 담당자',
      count: overview.reviewerCount,
      unit: '명',
      icon: IconUserCheck,
    },
  ];
  const stages = [
    { label: '응시 전', count: applicants.notStarted, color: 'var(--pending)' },
    { label: '응시 중', count: applicants.inProgress, color: 'var(--accent)' },
    { label: '응시 완료', count: applicants.completed, color: 'var(--body)' },
  ];
  const total =
    applicants.notStarted + applicants.inProgress + applicants.completed;
  // 응시 내역이 없을 때는 완료율을 0%로 오해하지 않도록 비워 둔다.
  const completed = total > 0 ? (applicants.completed / total) * 100 : 0;
  const started =
    total > 0
      ? ((applicants.completed + applicants.inProgress) / total) * 100
      : 0;
  return (
    <main className="container pt-11 pb-18">
      <h1 className="title-page">운영 현황</h1>
      <dl
        aria-label="회원과 기업"
        className="operator-people mt-7 grid grid-cols-4 gap-4 max-md:grid-cols-2 max-md:gap-3"
      >
        {people.map(({ label, count, unit, icon }) => (
          <div key={label} className="operator-card">
            <dt className="flex items-center justify-between gap-1">
              {label}
              <span>
                <Icon icon={icon} size={20} />
              </span>
            </dt>
            <dd className="operator-count">
              {count.toLocaleString('ko-KR')}
              <small>{unit}</small>
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 grid grid-cols-2 gap-5 max-md:grid-cols-1 max-md:gap-3">
        <section className="operator-card flex flex-col">
          <h2 className="title-section">시험 현황</h2>
          <div className="operator-open-exams">
            <p>지금 응시할 수 있는 시험</p>
            <p className="operator-count">
              {openExamCount.toLocaleString('ko-KR')}
              <small>개</small>
            </p>
            <progress
              max={examCount || 1}
              value={openExamCount}
              aria-label="전체 시험 중 응시 가능한 시험"
              aria-valuetext={
                examCount
                  ? `전체 ${examCount}개 중 ${openExamCount}개`
                  : '등록된 시험 없음'
              }
            />
            <p className="text-cell text-muted text-end">
              전체 시험 {examCount.toLocaleString('ko-KR')}개
            </p>
          </div>
        </section>
        <section className="operator-card">
          <h2 className="title-section">기업 시험 응시 현황</h2>
          <div className="operator-applicants">
            <div
              className="operator-ring"
              style={{
                background: total
                  ? `conic-gradient(var(--body) ${completed}%, var(--accent) ${completed}% ${started}%, var(--pending) ${started}%)`
                  : 'var(--track)',
              }}
            >
              <span>
                완료율
                <strong>{total ? `${Math.round(completed)}%` : '—'}</strong>
              </span>
            </div>
            <dl>
              {stages.map(({ label, count, color }) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3"
                >
                  <dt className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: color }}
                    />
                    {label}
                  </dt>
                  <dd>{count.toLocaleString('ko-KR')}명</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </div>
    </main>
  );
}
