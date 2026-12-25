'use client';
import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Clock3,
  Target,
  UserRound,
  Monitor,
  Star,
  ArrowRight,
} from 'lucide-react';
import { type Problem, getRubric, usesWorkspace } from '@/catalog';
import {
  useLearner,
  getReviews,
  averageStars,
  type Submission,
  type Review,
} from '@/session';
import { BookmarkButton, Coin } from '@/common';
import { Stars } from '@/discovery';
import { Cover } from '@/art';
import { Entry } from './entry';
import { Workspace, Result } from './workspace';

function Reviews({ reviews }: { reviews: Review[] }) {
  const [order, setOrder] = useState('최신순');
  if (!reviews.length) {
    return (
      <div className="empty">
        아직 후기가 없어요. 문제를 풀고 첫 후기를 남겨 보세요.
      </div>
    );
  }
  const sorted = [...reviews].sort((a, b) =>
    order === '최신순' ? b.date - a.date : b.stars - a.stars,
  );
  return (
    <>
      <div className="review-summary">
        <div>
          <strong>{averageStars(reviews)}</strong>
          <p>후기 {reviews.length}개</p>
        </div>
        <div>
          {[5, 4, 3, 2, 1].map((stars) => {
            const count = reviews.filter(
              (review) => review.stars === stars,
            ).length;
            return (
              <div key={stars} className="rating-row">
                {stars}점<progress max={reviews.length} value={count} />
                {count}
              </div>
            );
          })}
        </div>
      </div>
      <div className="between">
        <h3>사용자 후기</h3>
        <select
          aria-label="후기 정렬"
          value={order}
          onChange={(event) => setOrder(event.target.value)}
        >
          <option>최신순</option>
          <option>별점순</option>
        </select>
      </div>
      {sorted.map((review) => (
        <article key={review.date} className="review">
          <div className="line">
            <b>{review.author}</b>
            <span className="stars">
              <Star size={15} stroke="#ffb222" fill="#ffb222" />
              {review.stars}
            </span>
            <small>{new Date(review.date).toISOString().slice(0, 10)}</small>
          </div>
          <p className="prose">{review.text}</p>
        </article>
      ))}
    </>
  );
}
export function Rubric({ problem }: { problem: Problem }) {
  return (
    <div>
      <h3>채점 기준표</h3>
      <div className="rubric">
        {getRubric(problem).map((row) => (
          <div key={row.name} className="between">
            <span>{row.name}</span>
            <b>{row.points}점</b>
          </div>
        ))}
        <div className="between">
          <b>통과 기준</b>
          <b className="blue">{problem.solution ? 100 : 70}점 이상</b>
        </div>
      </div>
    </div>
  );
}

export function ProblemView({
  problem,
  resultTime,
}: {
  problem: Problem;
  resultTime: number;
}) {
  const { profile, isReady } = useLearner();
  const [tab, setTab] = useState('문제 소개');
  const [isEntering, setIsEntering] = useState(false);
  const [isSolving, setIsSolving] = useState(false);
  const [result, setResult] = useState<Submission>();
  const past = profile.history.find(
    (record) => record.id === problem.id && record.submitted === resultTime,
  );
  const [isPastVisible, setIsPastVisible] = useState(Boolean(resultTime));
  const shown = result ?? (isPastVisible ? past : undefined);
  const reviews = getReviews(problem, profile.reviews);
  const draft = profile.drafts[problem.id];
  const hasSubmitted = profile.history.some(
    (record) => record.id === problem.id,
  );
  function showDetail(nextTab: string) {
    setResult(undefined);
    setIsPastVisible(false);
    setTab(nextTab);
    window.scrollTo(0, 0);
  }
  if (isSolving && draft) {
    return (
      <Workspace
        problem={problem}
        draft={draft}
        onSubmit={(record) => {
          setIsSolving(false);
          setResult(record);
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  return (
    <div className="page">
      {shown ? (
        <Result
          problem={problem}
          result={shown}
          onBack={showDetail}
          onRetry={() => setIsEntering(true)}
        />
      ) : (
        <>
          <Link className="text-link" href="/market">
            <ArrowLeft size={17} />
            오픈마켓
          </Link>
          <div className="split detail">
            <div>
              <div className="meta">
                <span className={'level ' + problem.level}>
                  {problem.level}
                </span>
                {problem.type}
                <i />
                {problem.goal}
              </div>
              <h1>{problem.title}</h1>
              <div className="line">
                <UserRound size={18} />
                출제자 <b>{problem.author}</b>
                <Stars problem={problem} />
              </div>
              <div className="tabs">
                {['문제 소개', '채점 기준표', '후기'].map((name) => (
                  <button
                    key={name}
                    aria-pressed={tab === name}
                    onClick={() => setTab(name)}
                  >
                    {name}
                    {name === '후기' ? ' ' + reviews.length : ''}
                  </button>
                ))}
              </div>
              {tab === '문제 소개' ? (
                <div className="stack">
                  <h3>문제 상황</h3>
                  <p className="prose">{problem.scenario}</p>
                  <h3>수행 과제와 제출물</h3>
                  <p className="prose">{problem.task}</p>
                </div>
              ) : tab === '채점 기준표' ? (
                <Rubric problem={problem} />
              ) : (
                <Reviews reviews={reviews} />
              )}
            </div>
            <aside className="summary">
              <Cover problem={problem} />
              <BookmarkButton problem={problem} />
              <div className="stack">
                <div className="between">
                  <b>응시료</b>
                  <h2>
                    {draft ? (
                      '추가 비용 없음'
                    ) : (
                      <>
                        <Coin />
                        {problem.fee} 토큰
                      </>
                    )}
                  </h2>
                </div>
                <div className="between">
                  <span className="line">
                    <Clock3 size={17} />
                    예상 시간
                  </span>
                  {problem.minutes}분
                </div>
                <div className="between">
                  <span className="line">
                    <Target size={17} />
                    통과 기준
                  </span>
                  {problem.solution ? 100 : 70}점 이상
                </div>
                <div className="between">
                  <span className="line">
                    <Monitor size={17} />
                    풀이 환경
                  </span>
                  {usesWorkspace(problem) ? '가상환경 IDE' : '기본 답안지'}
                </div>
                <button
                  disabled={!isReady}
                  className="primary"
                  onClick={() => setIsEntering(true)}
                >
                  {draft
                    ? '이어서 풀기'
                    : hasSubmitted
                      ? '다시 응시'
                      : '문제 풀기'}
                  <ArrowRight size={18} />
                </button>
              </div>
            </aside>
          </div>
        </>
      )}
      {isEntering && (
        <Entry
          problem={problem}
          isRetry={hasSubmitted}
          onClose={() => setIsEntering(false)}
          onStart={() => {
            showDetail('문제 소개');
            setIsEntering(false);
            setIsSolving(true);
          }}
        />
      )}
    </div>
  );
}
