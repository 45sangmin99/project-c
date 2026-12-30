import type { CompletedExample } from '@/lib/server/replays/assigned';
import Link from 'next/link';
import { IconArrowRight } from '@tabler/icons-react';
import { destination, ongoing, submitted, type Plan } from './use-practice';
import styles from './home-agent.module.css';

export function PracticeSuggestion({
  examples,
  plan,
  name,
  onFocus,
  onHistory,
}: {
  examples?: CompletedExample[];
  plan: Plan;
  name: string;
  onFocus: () => void;
  onHistory: () => void;
}) {
  const { current, goal } = plan;
  const resume = current && ongoing(current);
  const review = current && submitted(current);
  const example = examples?.[0];
  if (example && !resume && !goal && !review)
    return (
      <div className={styles.suggestion} aria-live="polite">
        <h1>
          {name}님, {example.client} 풀이를 돌아볼까요?
        </h1>
        <p>
          {example.title} · 연습 완료
          <br />
          공개 풀이 재구성 · 자체 채점 {example.score} / {example.maximum}
        </p>
        <Link href={example.href}>
          평가 결과 보기 <IconArrowRight size={16} />
        </Link>
      </div>
    );
  const heading = resume
    ? current.client + ' 과제를 이어서 풀까요?'
    : review
      ? '지난 제출을 돌아볼까요?'
      : goal
        ? [goal.company, goal.role].filter(Boolean).join(' ') +
          ' 준비 중이시군요.'
        : name + '님, 어디에 지원할 계획인가요?';
  const text = resume
    ? '마지막으로 작업한 ‘' + current.title + '’에 이어서 들어갈 수 있어요.'
    : review
      ? (current.grade?.next ??
        '‘' +
          current.title +
          '’의 제출 내용을 보면서 다음에 보완할 점을 정리해 봐요.')
      : current
        ? '‘' + current.title + '’부터 연습해 볼 수 있어요.'
        : goal
          ? plan.job
            ? '지원 일정을 달력에 표시했어요.'
            : '아직 일치하는 공개 과제를 찾지 못했어요. 다른 기업이나 직무를 알려주시면 다시 찾아볼게요.'
          : '준비 중인 기업이나 직무를 알려주세요. 관련 과제를 찾아보고, 지원 마감일이 있으면 일정도 함께 보여드릴게요.';
  return (
    <div className={styles.suggestion} aria-live="polite">
      <h1>{heading}</h1>
      <p>{text}</p>
      {resume ? (
        <Link href={destination(current)}>
          이어 풀기 <IconArrowRight size={16} />
        </Link>
      ) : review ? (
        <button type="button" onClick={onHistory}>
          연습 기록 보기 <IconArrowRight size={16} />
        </button>
      ) : (
        <button type="button" onClick={onFocus}>
          {goal ? '목표 변경하기' : '준비할 목표 알려주기'}{' '}
          <IconArrowRight size={16} />
        </button>
      )}
    </div>
  );
}
