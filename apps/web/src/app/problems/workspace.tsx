'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Clock3, Star } from 'lucide-react';
import { type Problem, getRubric } from '@/catalog';
import { type Draft, type Submission, useLearner } from '@/session';
import { archiveStudio } from '@/solver';
import { PromptStudio } from './solver/studio';
import { ConversationRecord } from './solver/conversations';
import { evaluateAnswer } from '@/grading';

function clock(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((unit) => String(unit).padStart(2, '0'))
    .join(':');
}
type WorkspaceProps = {
  problem: Problem;
  draft: Draft;
  onSubmit: (record: Submission) => void;
};
export function Workspace({ problem, draft, onSubmit }: WorkspaceProps) {
  const router = useRouter();
  const { setProfile, hasError } = useLearner();
  const [elapsed, setElapsed] = useState(draft.elapsed);
  const initialTimeRef = useRef(draft.elapsed);
  const [message, setMessage] = useState('');
  const { id } = problem;
  useEffect(() => {
    const start = Date.now();
    function updateTime() {
      const time =
        initialTimeRef.current + Math.floor((Date.now() - start) / 1000);
      setElapsed(time);
      return time;
    }
    function saveTime() {
      const time = updateTime();
      setProfile((current) => {
        const saved = current.drafts[id];
        if (!saved) {
          return current;
        }
        return {
          ...current,
          drafts: { ...current.drafts, [id]: { ...saved, elapsed: time } },
        };
      });
    }
    const timer = setInterval(updateTime, 1000);
    const checkpoint = setInterval(saveTime, 5000);
    window.addEventListener('pagehide', saveTime);
    return () => {
      clearInterval(timer);
      clearInterval(checkpoint);
      window.removeEventListener('pagehide', saveTime);
      saveTime();
    };
  }, [id, setProfile]);
  function saveDraft(change: Partial<Draft>) {
    setMessage('');
    setProfile((current) => {
      const saved = current.drafts[id];
      if (!saved) {
        return current;
      }
      return {
        ...current,
        drafts: { ...current.drafts, [id]: { ...saved, ...change, elapsed } },
      };
    });
  }
  function submit() {
    if (!draft.answer.trim()) {
      setMessage('제출할 답안을 입력해 주세요.');
      return;
    }
    const grade = evaluateAnswer(problem, draft.answer);
    const record: Submission = {
      ...draft,
      ...grade,
      studio: draft.studio && archiveStudio(draft.studio),
      id,
      elapsed,
      submitted: Date.now(),
    };
    setProfile((current) => {
      const drafts = { ...current.drafts };
      delete drafts[id];
      const isFirstPass =
        grade.score >= 70 &&
        !current.history.some(
          (attempt) => attempt.id === id && attempt.score >= 70,
        );
      return {
        ...current,
        drafts,
        history: [record, ...current.history],
        balance: current.balance + (isFirstPass ? 10 : 0),
      };
    });
    onSubmit(record);
  }
  if (!problem.answers) {
    return (
      <PromptStudio
        problem={problem}
        draft={draft}
        clock={clock(elapsed)}
        onSave={saveDraft}
        onSubmit={submit}
        hasError={hasError}
        onExit={() => router.push('/activity')}
      />
    );
  }
  return (
    <div className="stack">
      <div className="between work-actions">
        <span className="line">
          <Clock3 size={18} />
          {clock(elapsed)}
        </span>
        <div className="actions">
          <button
            onClick={() => router.push('/activity')}
            className="secondary"
          >
            저장 후 나가기
          </button>
          <button className="primary" onClick={submit}>
            제출 및 채점
          </button>
        </div>
      </div>
      <div className="work-grid">
        <div className="stack panel">
          <h2>{problem.title}</h2>
          <p className="prose">{problem.scenario}</p>
          <h3>수행 과제</h3>
          <p className="prose">{problem.task}</p>
        </div>
        <div className="stack panel">
          <h3>정답 선택</h3>
          {problem.answers.map((answer) => (
            <button
              className="choice"
              aria-pressed={draft.answer === answer}
              onClick={() => saveDraft({ answer })}
              key={answer}
            >
              {answer}
            </button>
          ))}
          {message && (
            <div role="alert" className="warning">
              {message}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
type ResultProps = {
  problem: Problem;
  result: Submission;
  onBack: (tab: string) => void;
  onRetry: () => void;
};
export function Result({ problem, result, onBack, onRetry }: ResultProps) {
  const { profile, setProfile } = useLearner();
  const [stars, setStars] = useState(5);
  const [review, setReview] = useState('');
  const hasReviewed = profile.reviews.some((entry) => entry.id === problem.id);
  function postReview() {
    if (!review.trim()) {
      return;
    }
    const entry = {
      id: problem.id,
      stars,
      text: review.trim(),
      author: '지우',
      date: Date.now(),
    };
    setProfile((current) => ({
      ...current,
      reviews: [entry, ...current.reviews],
    }));
    onBack('후기');
  }
  return (
    <div className="stack">
      <h1>채점 결과</h1>
      <div className="work-grid">
        <div className="stack panel">
          <h3>{problem.title}</h3>
          <h2 className="blue">
            {result.score >= 70 ? '통과했습니다' : '다시 도전해 보세요'} ·{' '}
            {result.score}점
          </h2>
          <small>
            풀이 시간 {clock(result.elapsed)} ·{' '}
            {problem.solution ? '정답 대조' : '키워드 기반 모의 채점'}
          </small>
          {getRubric(problem).map((row, i) => (
            <div key={row.name} className="between">
              {row.name}
              <b>{result.checks[i] ? row.points : 0}점</b>
            </div>
          ))}
          <details>
            <summary>제출한 답안 보기</summary>
            <p className="prose">{result.answer}</p>
            {result.studio && <ConversationRecord studio={result.studio} />}
          </details>
          <div className="actions">
            <Link href="/activity" className="secondary">
              내 활동
            </Link>
            <button className="primary" onClick={onRetry}>
              {profile.drafts[problem.id] ? '이어서 풀기' : '다시 응시'}
            </button>
          </div>
        </div>
        <div className="stack panel">
          <h3>문제 후기</h3>
          {hasReviewed ? (
            <>
              <span className="line">
                <CheckCircle2 />
                이미 후기를 등록했습니다.
              </span>
              <button className="secondary" onClick={() => onBack('후기')}>
                후기 보기
              </button>
            </>
          ) : (
            <>
              <div className="line">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    aria-label={value + '점'}
                    aria-pressed={stars === value}
                    onClick={() => setStars(value)}
                  >
                    <Star
                      color="#ffb222"
                      fill={value <= stars ? '#ffb222' : 'none'}
                    />
                  </button>
                ))}
              </div>
              <textarea
                placeholder="어떤 점이 도움이 됐나요?"
                aria-label="후기 내용"
                value={review}
                maxLength={1000}
                rows={5}
                onChange={(event) => setReview(event.target.value)}
              />
              <button
                className="primary"
                disabled={!review.trim()}
                onClick={postReview}
              >
                후기 등록
              </button>
            </>
          )}
          <button className="text-link" onClick={() => onBack('문제 소개')}>
            문제 상세로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}
