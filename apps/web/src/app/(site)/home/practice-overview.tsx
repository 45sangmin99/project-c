'use client';
import {
  IconArrowRight,
  IconChevronLeft,
  IconChevronRight,
  IconPlayerPlayFilled,
} from '@tabler/icons-react';
import Link from 'next/link';
import { sampleAttempts } from '@/app/sample-attempts';
import { useEffect, useState } from 'react';
import { practiceStates } from '@/components/solver/practice-record';
import { lastPractice } from '@/components/solver/practice-activity';
import { SkillOverview } from './skill-overview';
import type { CatalogEntry } from '@/lib/practice-catalog';
import styles from './practice-overview.module.css';

type Problem = Pick<
  CatalogEntry,
  'id' | 'title' | 'client' | 'job' | 'hasFollowUp'
>;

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
  const pending = data?.pending ?? [];
  const position = index % Math.max(pending.length, 1);
  const problem = pending[position];
  return (
    <div className={styles.overview}>
      <section className={styles.resume}>
        <div className={styles.heading}>
          <h2>이어서 풀기</h2>
          {pending.length > 1 && (
            <div className={styles.nav}>
              <button
                aria-label="이전 풀이"
                onClick={() =>
                  setIndex((position + pending.length - 1) % pending.length)
                }
              >
                <IconChevronLeft size={17} />
              </button>
              {position + 1} / {pending.length}
              <button
                aria-label="다음 풀이"
                onClick={() => setIndex((position + 1) % pending.length)}
              >
                <IconChevronRight size={17} />
              </button>
            </div>
          )}
        </div>
        {data && !problem && sample ? (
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
