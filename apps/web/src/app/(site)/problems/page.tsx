import { IconBriefcase } from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProblemSearch } from '@/components/problems/problem-search';
import { ProblemTable } from '@/components/problems/problem-table';
import { ButtonLink } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/layout';
import { listProblems } from '@/lib/practice-catalog';

export const metadata: Metadata = { title: '실무 문제' };

export default async function ProblemsPage({
  searchParams,
}: PageProps<'/problems'>) {
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.trim() : '';
  const problems = await listProblems(query);

  return (
    <main className="sphinx-page container pt-12 pb-16 max-md:pt-8">
      <div className="grid grid-cols-[1fr_minmax(360px,440px)] items-center gap-x-10 gap-y-5 max-lg:grid-cols-1">
        <div>
          <h1 className="sphinx-title">
            어떤 <span className="home-highlight">문제</span>를 풀어볼까요?
          </h1>
          <p className="sphinx-lede">
            기업이 공개한 과제를 한국어로 읽고 가상 데스크톱에서 풀어 보세요.
          </p>
        </div>
        <ProblemSearch query={query} />
      </div>
      <section className="mt-8 max-md:mt-6" aria-label="문제 목록">
        {problems.length === 0 ? (
          <>
            <h2 id="problems-title" className="title-list">
              ‘{query}’ 검색 결과
            </h2>
            <EmptyState
              title="맞는 문제를 찾지 못했어요"
              description="다른 기업명이나 직무로 검색해 보세요."
              action={<ButtonLink href="/problems">전체 문제 보기</ButtonLink>}
            />
          </>
        ) : (
          <ProblemTable key={query} problems={problems} query={query} />
        )}
      </section>
      <div className="mt-8 flex justify-end">
        <Link
          href="/company/interviewer"
          className="label-button inline-flex min-h-11 items-center gap-2 text-muted hover:text-blue-hover"
        >
          <Icon icon={IconBriefcase} size={17} />
          기업용 면접관 화면
        </Link>
      </div>
    </main>
  );
}
