import type { GreetingReply } from '@project-c/contracts';
import { PracticeLink } from '@/components/solver/practice/practice-links';
import appear from '@/components/assistant/appear.module.css';
import styles from './home-agent.module.css';

interface GreetingChoicesProps {
  readonly greeting: GreetingReply;
  readonly onStart: () => void;
  readonly onJob: (job: string) => void;
  readonly onSkip: (problemId: string) => void;
  readonly onQuiet: () => void;
}

/** 먼저 건넨 말에 타자를 치지 않고 답하는 버튼 */
export function GreetingChoices({
  greeting: { kind, problem, start, link, jobs, canChange },
  onStart,
  onJob,
  onSkip,
  onQuiet,
}: GreetingChoicesProps) {
  if (kind === 'none') {
    return null;
  }
  return (
    <div
      className={`${styles.choices} ${appear.appear}`}
      data-late=""
      role="group"
      aria-label="답 고르기"
    >
      {start && (
        <button type="button" data-primary="" onClick={onStart}>
          시작하기
        </button>
      )}
      {link && (
        <PracticeLink href={link.href} prefetch={false} data-primary="">
          {link.label}
        </PracticeLink>
      )}
      {jobs.map((job) => (
        <button key={job} type="button" onClick={() => onJob(job)}>
          {job}
        </button>
      ))}
      {canChange && problem && (
        <button type="button" onClick={() => onSkip(problem.id)}>
          다른 문제
        </button>
      )}
      <button type="button" onClick={onQuiet}>
        오늘은 괜찮아요
      </button>
    </div>
  );
}
