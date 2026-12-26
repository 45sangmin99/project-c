import { IconBriefcase } from '@tabler/icons-react';
import { FeaturedProblem } from '@/components/problems/featured-problem';
import { PausedProblem } from '@/components/problems/paused-problem';
import { ProblemSearch } from '@/components/problems/problem-search';
import { ProblemTable } from '@/components/problems/problem-table';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/layout';
import {
  sampleProblems,
  sampleRecommendation,
  searchSampleProblems,
} from '@/app/sample-problems';

export default async function ProblemsPage({
  searchParams,
}: PageProps<'/problems'>) {
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.trim() : '';
  return (
    <main className="container pt-10 pb-18">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,540px)] items-end gap-x-12 gap-y-[22px] max-lg:grid-cols-1">
        <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="title-page">어떤 부탁부터 들어볼까요?</h1>
            <ButtonLink href="/company/interviewer" size="small">
              <Icon icon={IconBriefcase} size={16} />
              기업용
            </ButtonLink>
          </div>
          <p className="mt-[5px]">
            고객의 말은 짧습니다. 필요한 조건은 물어서 알아냅니다.
          </p>
        </div>
        <ProblemSearch query={query} />
      </div>
      {query === '' ? <ProblemList /> : <SearchResults query={query} />}
    </main>
  );
}

function ProblemList() {
  const pausedProblem = sampleProblems.find(({ state }) => state === 'paused');
  return (
    <>
      <div className="mt-[34px] flex gap-5 *:first:flex-1 max-lg:flex-col">
        {sampleRecommendation && (
          <FeaturedProblem recommendation={sampleRecommendation} />
        )}
        {pausedProblem && (
          <div className="grid w-[372px] shrink-0 max-lg:w-full">
            <PausedProblem problem={pausedProblem} />
          </div>
        )}
      </div>
      <section className="mt-14" aria-labelledby="problems-title">
        <h2 id="problems-title" className="title-list mb-5">
          전체 문제
        </h2>
        <ProblemTable problems={sampleProblems} />
      </section>
    </>
  );
}

interface SearchResultsProps {
  readonly query: string;
}

function SearchResults({ query }: SearchResultsProps) {
  const problems = searchSampleProblems(query);
  return (
    <section className="mt-12" aria-labelledby="problems-title">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 id="problems-title" className="title-list">
          ‘{query}’ 검색 결과
        </h2>
        {problems.length > 0 && (
          <TextLink href="/problems">전체 문제 보기</TextLink>
        )}
      </div>
      {problems.length === 0 ? (
        <EmptyState
          title="맞는 문제를 찾지 못했어요"
          description="다른 말로 적거나 전체 문제에서 골라 보세요."
          action={<ButtonLink href="/problems">전체 문제 보기</ButtonLink>}
        />
      ) : (
        <ProblemTable key={query} problems={problems} />
      )}
    </section>
  );
}
