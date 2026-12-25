'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Target } from 'lucide-react';
import { PROBLEMS } from '@/catalog';
import { useLearner } from '@/session';
import { GoalsButton, Coin } from '@/common';
import { ProblemGrid } from '@/discovery';

export default function Activity() {
  const { profile } = useLearner();
  const [tab, setTab] = useState('이어서 풀기');
  const problems = PROBLEMS.filter((problem) =>
    tab === '북마크'
      ? profile.bookmarks.includes(problem.id)
      : Boolean(profile.drafts[problem.id]),
  );
  return (
    <div className="page">
      <div className="between">
        <h1>내 활동</h1>
        <span className="line">
          <Coin />
          {profile.balance.toLocaleString('ko-KR')} 토큰
        </span>
      </div>
      <div className="panel between goals">
        <div>
          <h3 className="line">
            <Target className="blue" size={20} />내 학습 목표
          </h3>
          <p>
            {profile.goals.join(' · ') ||
              '역량을 설정해 맞춤 문제를 추천받으세요.'}
          </p>
        </div>
        <GoalsButton />
      </div>
      <div className="tabs">
        {['이어서 풀기', '제출 기록', '북마크'].map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === '제출 기록' ? (
        profile.history.map((attempt) => (
          <Link
            className="record between"
            key={attempt.submitted}
            href={'/problems/' + attempt.id + '?result=' + attempt.submitted}
          >
            <div>
              {PROBLEMS.find((problem) => problem.id === attempt.id)?.title}
              <p>{new Date(attempt.submitted).toLocaleString('ko-KR')}</p>
            </div>
            <span className="line">
              {attempt.score}점<ChevronRight size={18} />
            </span>
          </Link>
        ))
      ) : (
        <ProblemGrid problems={problems} />
      )}
      {!(tab === '제출 기록' ? profile.history.length : problems.length) && (
        <div className="empty">
          아직 기록이 없어요.
          <Link className="secondary" href="/market">
            문제 찾기
          </Link>
        </div>
      )}
    </div>
  );
}
