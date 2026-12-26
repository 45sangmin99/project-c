import { IconBriefcase } from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { sampleAttempts } from '@/app/sample-attempts';
import {
  sampleProblems,
  sampleRecommendation,
  searchSampleProblems,
} from '@/app/sample-problems';
import { FeaturedProblem } from '@/components/problems/featured-problem';
import { PausedProblem } from '@/components/problems/paused-problem';
import { ProblemSearch } from '@/components/problems/problem-search';
import { ProblemTable } from '@/components/problems/problem-table';
import { ButtonLink } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/layout';

export const metadata: Metadata = { title: '문제' };

export default async function ProblemsPage({
  searchParams,
}: PageProps<'/problems'>) {
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.trim() : '';
  const problems = query ? searchSampleProblems(query) : sampleProblems;
  const paused = sampleProblems.find(({ state }) => state === 'paused');
  const attempt = sampleAttempts.find(
    ({ state, problemId }) => state === 'paused' && problemId === paused?.id,
  );

  return (
    <main className="sphinx-page container pt-12 pb-16 max-md:pt-8">
      <div className="grid grid-cols-[1fr_minmax(360px,440px)] items-center gap-x-10 gap-y-5 max-lg:grid-cols-1">
        <div>
          <h1 className="sphinx-title">
            어떤 <span className="home-highlight">문제</span>를 풀어볼까요?
          </h1>
          <p className="sphinx-lede">
            고객에게 필요한 조건을 묻고 AI와 함께 해결해 보세요.
          </p>
        </div>
        <ProblemSearch query={query} />
      </div>
      {!query && (sampleRecommendation || paused) && (
        <div className="mt-8 flex gap-5 max-lg:flex-col max-md:mt-6 max-md:gap-4">
          {sampleRecommendation && (
            <FeaturedProblem recommendation={sampleRecommendation} />
          )}
          {paused && <PausedProblem problem={paused} attempt={attempt} />}
        </div>
      )}
      <section className="mt-12 max-md:mt-9" aria-labelledby="problems-title">
        {problems.length === 0 ? (
          <>
            <h2 id="problems-title" className="title-list">
              ‘{query}’ 검색 결과
            </h2>
            <EmptyState
              title="맞는 문제를 찾지 못했어요"
              description="다른 말로 적거나 전체 문제에서 골라 보세요."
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
          기업용
        </Link>
      </div>
    </main>
  );
}
