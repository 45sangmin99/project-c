import type { Metadata } from 'next';
import { BlindNotice } from '@/components/operator/grading-header';
import { GradingTable } from '@/components/operator/grading-table';

export const metadata: Metadata = { title: '채점 · AI 백준' };

export default function GradingListPage() {
  return (
    <main className="container pt-11 pb-18">
      <h1 className="title-page">채점</h1>
      <BlindNotice />
      <div className="mt-7">
        <GradingTable />
      </div>
    </main>
  );
}
