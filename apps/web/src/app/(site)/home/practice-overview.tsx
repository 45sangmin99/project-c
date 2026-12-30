'use client';
import {
  IconArrowRight,
  IconChevronLeft,
  IconChevronRight,
  IconPlayerPlayFilled,
} from '@tabler/icons-react';
import { PRACTICE_INTERESTS, type Suggestion } from '@project-c/contracts';
import Link from 'next/link';
import { sampleAttempts } from '@/app/sample-attempts';
import { useEffect, useState } from 'react';
import { practiceStates } from '@/components/solver/practice-record';
import { lastPractice } from '@/components/solver/practice-activity';
import { SkillOverview } from './skill-overview';
import { CoachGoal } from './coach-goal';
import { useCoach } from './use-coach';
import { useSuggestion } from './use-suggestion';
import type { CatalogEntry } from '@/lib/practice-catalog';
import styles from './practice-overview.module.css';

type Problem = Pick<
  CatalogEntry,
  'id' | 'title' | 'client' | 'job' | 'hasFollowUp'
>;

const KIND_LABELS: Readonly<Record<Suggestion['kind'], string>> = {
  resume: '풀던 문제',
  job: '공고 준비',
  new: '새 문제',
};

const sample = sampleAttempts.find((attempt) => attempt.state === 'paused');

async function overview(owner: string | null, problems: Problem[]) {
  const states = await practiceStates(problems.map((p) => p.id));
  const pending = problems
    .flatMap((problem) => {
      const { id, hasFollowUp } = problem;
      const state = states[id];
      const questions = state === 'submitted' && hasFollowUp;
      if (!questions && state !== 'in-progress' && state !== 'paused')
        return [];
      return [
        {
          ...problem,
          questions,
          last: lastPractice(owner, id),
          label: questions
            ? '후속 질문'
            : state === 'paused'
              ? '일시 정지'
              : '풀이 중',
        },
      ];
    })
    .sort((a, b) => b.last - a.last);
  return { pending };
}

export function PracticeOverview({
  owner,
  problems,
}: {
  owner: string | null;
  problems: Problem[];
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof overview>>>();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let request = 0;
    function refresh() {
      const current = ++request;
      void overview(owner, problems).then((result) => {
        if (current === request) setData(result);
      });
    }
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      request++;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [owner, problems]);
  const situation = data
    ? data.pending.map(({ id, label }) => id + label).join()
    : null;
  const { state, interest, chooseInterest } = useSuggestion(owner, situation);
  const coaching = useCoach(owner, situation);
  const coach = coaching?.status === 'ready' ? coaching.coach : null;
  const offered = state?.status === 'ready' ? state.suggestion : null;
  // 코치의 목표가 있으면 새 문제는 코치가 권한다. 풀던 문제는 그보다 먼저 보여 준다.
  const suggestion =
    offered && (offered.kind === 'resume' || !coach) ? offered : null;
  const pending = (data?.pending ?? []).filter(
    ({ id }) => id !== suggestion?.problemId,
  );
  const items = [
    ...(suggestion ? (['suggestion'] as const) : []),
    ...(coach ? (['coach'] as const) : []),
    ...pending,
  ];
  const count = items.length;
  const position = index % Math.max(count, 1);
  const item = items[position];
  const problem = typeof item === 'object' ? item : undefined;
  const isChoosing =
    (state?.status === 'loading' || coaching?.status === 'loading') &&
    pending.length === 0;
  const needsInterest = state?.status === 'ready' && count === 0;
  return (
    <div className={styles.overview}>
      <section className={styles.resume}>
        <div className={styles.heading}>
          <h2>{state ? '지금 할 일' : '이어서 풀기'}</h2>
          {count > 1 && (
            <div className={styles.nav}>
              <button
                aria-label="이전 풀이"
                onClick={() => setIndex((position + count - 1) % count)}
              >
                <IconChevronLeft size={17} />
              </button>
              {position + 1} / {count}
              <button
                aria-label="다음 풀이"
                onClick={() => setIndex((position + 1) % count)}
              >
                <IconChevronRight size={17} />
              </button>
            </div>
          )}
        </div>
        {isChoosing ? (
          <div className={styles.body}>
            <p role="status">지금 할 일을 고르고 있어요…</p>
          </div>
        ) : item === 'coach' && coach ? (
          <CoachGoal coach={coach} />
        ) : item === 'suggestion' && suggestion ? (
          <div className={styles.body} aria-live="polite">
            <p>
              <span>{KIND_LABELS[suggestion.kind]}</span>
              {suggestion.client} · {suggestion.job}
            </p>
            <h3 className={styles.suggested}>{suggestion.title}</h3>
            <p className={styles.reason}>{suggestion.reason}</p>
            <div className={styles.actions}>
              <Link href={suggestion.href} prefetch={false}>
                {suggestion.kind === 'resume' && (
                  <IconPlayerPlayFilled size={14} />
                )}
                {suggestion.kind === 'resume' ? '이어서 풀기' : '문제 보기'}
                {suggestion.kind !== 'resume' && <IconArrowRight size={17} />}
              </Link>
              {suggestion.kind !== 'resume' && interest && (
                <button type="button" onClick={() => chooseInterest(null)}>
                  {interest} 말고 다른 직무
                </button>
              )}
            </div>
          </div>
        ) : needsInterest ? (
          <div className={styles.body}>
            <h3>어떤 직무를 준비하세요?</h3>
            <p>고르면 지금 풀기 좋은 문제를 골라 드려요.</p>
            <div className={styles.interests}>
              {PRACTICE_INTERESTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => chooseInterest(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        ) : data && !problem && sample ? (
          <div className={styles.body}>
            <p>
              <span>일시 정지</span> {sample.date} · 실무 문제
            </p>
            <h3>{sample.title}</h3>
            <div className={styles.timing}>
              <div>
                사용 시간{' '}
                <b>
                  {sample.usedMinutes}분 / {sample.timeLimitMinutes}분
                </b>
              </div>
              <progress
                aria-label="사용 시간"
                value={sample.usedMinutes}
                max={sample.timeLimitMinutes}
              />
            </div>
            <Link href={'/problems/' + sample.problemId + '/solve'}>
              <IconPlayerPlayFilled size={14} />
              계속 풀기
            </Link>
          </div>
        ) : (
          data && (
            <div className={styles.body} aria-live="polite">
              <p>
                {problem ? (
                  <>
                    <span>{problem.label}</span>
                    {problem.client} · {problem.job}
                  </>
                ) : (
                  '아직 진행 중인 풀이가 없어요.'
                )}
              </p>
              <h3>{problem?.title ?? '연습할 기출문제를 골라 보세요'}</h3>
              <Link
                href={
                  problem
                    ? '/problems/' +
                      problem.id +
                      (problem.questions ? '/questions' : '/solve')
                    : '/problems'
                }
              >
                {problem && <IconPlayerPlayFilled size={14} />}
                {problem
                  ? problem.questions
                    ? '질문에 답하기'
                    : '계속 풀기'
                  : '문제 둘러보기'}
                {!problem && <IconArrowRight size={17} />}
              </Link>
            </div>
          )
        )}
      </section>
      <SkillOverview />
    </div>
  );
}
