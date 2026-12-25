'use client';
import { ChevronRight, Flame, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { SearchHero, ProblemGrid } from '@/discovery';
import { useLearner } from '@/session';
import { GoalsButton } from '@/common';
import { recommendProblems } from '@/search';
export default function Home() {
  const { profile } = useLearner();
  const hasGoals = profile.goals.length > 0;
  const popular = recommendProblems([]);
  const recommended = recommendProblems(profile.goals).slice(
    0,
    Math.max(3, profile.goals.length),
  );
  return (
    <>
      <SearchHero />
      <section className="section">
        <div className="between section-title">
          <h2>
            {hasGoals ? (
              <>
                <Sparkles className="blue" fill="#3877ff" />
                나를 위한 추천 문제
              </>
            ) : (
              <>
                <Flame className="hot" />
                지금 인기 있는 문제
              </>
            )}
          </h2>
          <GoalsButton />
        </div>
        <ProblemGrid problems={recommended} isPersonal={hasGoals} />
      </section>
      <section className="section">
        <div className="between section-title">
          <h2>
            {hasGoals ? (
              <>
                <Flame className="hot" />
                지금 인기 있는 문제
              </>
            ) : (
              '더 많은 문제'
            )}
          </h2>
          <Link href="/market" className="text-link">
            전체 문제 찾기
            <ChevronRight size={17} />
          </Link>
        </div>
        <ProblemGrid
          problems={popular
            .filter((problem) => !recommended.includes(problem))
            .slice(0, 3)}
        />
      </section>
    </>
  );
}
