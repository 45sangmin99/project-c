import type { Metadata } from 'next';
import { ProblemSearch } from '@/components/problems/problem-search';
import { ProblemTable } from '@/components/problems/problem-table';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/layout';
import { listProblems } from '@/lib/practice-catalog';

export const metadata: Metadata = { title: '실무 문제 · Sphinx' };

export default async function ProblemsPage({
  searchParams,
}: PageProps<'/problems'>) {
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.trim() : '';
  const problems = await listProblems(query);
  return (
    <main className="container pt-10 pb-18">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="title-page">실무 문제</h1>
          <p className="mt-2">
            기업이 공개한 과제를 한국어로 읽고 가상 데스크톱에서 풀어 보세요.
          </p>
        </div>
        <ProblemSearch query={query} />
      </div>
      <section className="mt-9" aria-label="문제 목록">
        {query && (
          <div className="mb-5 flex flex-wrap items-center gap-5">
            <h2 className="title-list">‘{query}’ 검색 결과</h2>
            <TextLink href="/problems">전체 문제 보기</TextLink>
          </div>
        )}
        {problems.length ? (
          <ProblemTable key={query} problems={problems} />
        ) : (
          <EmptyState
            title="맞는 문제가 없어요"
            description="다른 기업명이나 직무로 검색해 보세요."
            action={<ButtonLink href="/problems">전체 문제 보기</ButtonLink>}
          />
        )}
      </section>
      <div className="mt-6 flex justify-end">
        <TextLink href="/company/interviewer">기업용 면접관 화면</TextLink>
      </div>
    </main>
  );
}
