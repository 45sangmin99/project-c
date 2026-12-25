'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Clock3, Search, Star, Sparkles } from 'lucide-react';
import { Cover } from './art';
import { BookmarkButton, Coin } from './common';
import { type Problem } from './catalog';
import { useLearner, averageStars, getReviews } from './session';

export function SearchHero({
  initial = '',
  isMarket = false,
  onSearch,
}: {
  initial?: string;
  isMarket?: boolean;
  onSearch?: (term: string) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initial);
  function search(term: string) {
    setQuery(term.trim());
    onSearch?.(term.trim());
    router.push(
      '/market' + (term.trim() ? '?q=' + encodeURIComponent(term.trim()) : ''),
    );
  }
  return (
    <section className={'hero' + (isMarket ? ' market-hero' : '')}>
      <div className="hero-content">
        <h1>
          {isMarket ? (
            '어떤 문제를 풀고 싶나요?'
          ) : (
            <>
              지우님, 오늘은 <em>어떤 문제</em>를 풀까요?
            </>
          )}
        </h1>
        <form
          className="search"
          onSubmit={(event) => {
            event.preventDefault();
            search(query);
          }}
        >
          <Search size={23} aria-hidden="true" />
          <input
            type="search"
            aria-label="문제 검색 프롬프트"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="예) 30분 안에 풀 수 있는 초급 AI 코드 검증 문제"
            maxLength={180}
          />
          <button aria-label="문제 찾기" className="primary">
            <span>문제 찾기</span>
            <ArrowRight size={19} />
          </button>
        </form>
        <div className="topics">
          <b>추천 검색어</b>
          {['프롬프트 설계', '코드 검증', '데이터 분석'].map((topic) => (
            <button key={topic} onClick={() => search(topic)}>
              #{topic}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
export function Stars({ problem }: { problem: Problem }) {
  const { profile } = useLearner();
  const reviews = getReviews(problem, profile.reviews);
  return (
    <span className="stars">
      <Star size={15} fill="#ffb222" stroke="#ffb222" />
      {averageStars(reviews)} <small>({reviews.length})</small>
    </span>
  );
}
export function ProblemGrid({
  problems,
  isPersonal = false,
}: {
  problems: Problem[];
  isPersonal?: boolean;
}) {
  return (
    <div className="cards">
      {problems.map((problem) => (
        <article key={problem.id} className="problem-card">
          <Cover problem={problem} />
          <BookmarkButton problem={problem} />
          <div className="card-body">
            <div className="meta">
              <span className={'level ' + problem.level}>{problem.level}</span>
              {problem.type}
              <i />
              <Clock3 size={15} />
              {problem.minutes}분
            </div>
            <h3>
              <Link href={'/problems/' + problem.id}>{problem.title}</Link>
            </h3>
            {isPersonal && (
              <div className="reason">
                <Sparkles size={14} />
                학습 목표 · {problem.goal}
              </div>
            )}
            <div className="author">
              {problem.author}
              <Stars problem={problem} />
              <span className="cost">
                <Coin />
                {problem.fee}
              </span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
