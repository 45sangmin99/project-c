'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw, SearchX, X } from 'lucide-react';
import { GOALS, LEVELS, TYPES, PROBLEMS } from '@/catalog';
import { ProblemGrid, SearchHero } from '@/discovery';
import { matchesFilters, parseQuery, recommendProblems } from '@/search';
import { averageStars, getReviews, useLearner } from '@/session';

export function Market({ query }: { query: string }) {
  const [filters, setFilters] = useState(() => parseQuery(query));
  const [sort, setSort] = useState('추천순');
  const { profile } = useLearner();
  const router = useRouter();
  const ordered =
    sort === '추천순'
      ? [...new Set([...recommendProblems(profile.goals), ...PROBLEMS])]
      : PROBLEMS;
  const results = ordered.filter((problem) => matchesFilters(problem, filters));
  if (sort === '인기순') {
    results.sort((a, b) => b.popularity - a.popularity);
  }
  if (sort === '낮은 응시료순') {
    results.sort((a, b) => a.fee - b.fee);
  }
  if (sort === '평점순') {
    const score = (reviews: ReturnType<typeof getReviews>) =>
      reviews.length ? Number(averageStars(reviews)) : 0;
    results.sort(
      (a, b) =>
        score(getReviews(b, profile.reviews)) -
        score(getReviews(a, profile.reviews)),
    );
  }
  const times = Array.from(new Set([15, 30, 45, 60, filters.minutes]))
    .filter(Boolean)
    .sort((a, b) => a - b);
  function clear() {
    setFilters(parseQuery(''));
    setSort('추천순');
    router.replace('/market', { scroll: false });
  }
  return (
    <>
      <SearchHero
        initial={query}
        isMarket
        onSearch={(term) => setFilters(parseQuery(term))}
      />
      <section className="section">
        <div className="category">
          {['', ...GOALS].map((goal) => (
            <button
              className="chip"
              aria-pressed={goal === filters.goal}
              key={goal}
              onClick={() => setFilters({ ...filters, goal })}
            >
              {goal || '전체'}
            </button>
          ))}
        </div>
        <div className="filters">
          <select
            aria-label="유형"
            value={filters.type}
            onChange={(event) =>
              setFilters({ ...filters, type: event.target.value })
            }
          >
            <option value="">전체 유형</option>
            {TYPES.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
          <select
            aria-label="난이도"
            value={filters.level}
            onChange={(event) =>
              setFilters({ ...filters, level: event.target.value })
            }
          >
            <option value="">전체 난이도</option>
            {LEVELS.map((level) => (
              <option key={level}>{level}</option>
            ))}
          </select>
          <select
            aria-label="예상 시간"
            value={filters.minutes}
            onChange={(event) =>
              setFilters({ ...filters, minutes: Number(event.target.value) })
            }
          >
            <option value="0">전체 시간</option>
            {times.map((time) => (
              <option key={time} value={time}>
                {time}분 이내
              </option>
            ))}
          </select>
          {filters.keyword && (
            <button
              className="chip"
              onClick={() => setFilters({ ...filters, keyword: '' })}
            >
              {filters.keyword}
              <X size={14} />
            </button>
          )}
          <button className="text-link" onClick={clear}>
            <RotateCcw size={15} />
            초기화
          </button>
        </div>
        <div className="between section-title">
          <h2>
            문제 목록 <em aria-live="polite">{results.length}</em>
          </h2>
          <select
            aria-label="정렬"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            {['추천순', '인기순', '평점순', '낮은 응시료순'].map((mode) => (
              <option key={mode}>{mode}</option>
            ))}
          </select>
        </div>
        {results.length ? (
          <ProblemGrid problems={results} />
        ) : (
          <div className="empty">
            <SearchX />
            <h3>조건에 맞는 문제가 없어요</h3>
            <p>검색어를 바꾸거나 필터를 해제해 보세요.</p>
            <button className="secondary" onClick={clear}>
              전체 문제 보기
            </button>
          </div>
        )}
      </section>
    </>
  );
}
