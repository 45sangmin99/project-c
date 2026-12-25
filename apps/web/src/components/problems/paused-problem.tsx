import Link from 'next/link';
import { AttemptStatus } from '../attempt/attempt-status';
import { ButtonLink } from '../ui/button';
import type { ProblemSummary } from './problem';

interface PausedProblemProps {
  readonly problem: ProblemSummary;
}

export function PausedProblem({ problem }: PausedProblemProps) {
  return (
    <article className="flex flex-col justify-between gap-8 rounded-panel border border-line px-7 pt-7 pb-[26px]">
      <div>
        <AttemptStatus state={problem.state} />
        <blockquote className="mt-4 text-[1.4375rem] leading-[1.46] font-bold tracking-[-0.04em] text-balance text-ink">
          “{problem.request}”
        </blockquote>
        <p className="mt-3 font-medium">{problem.client}</p>
      </div>
      <div>
        <h2 className="title-sub">
          <Link
            href={`/problems/${problem.id}`}
            className="hover:text-blue-hover"
          >
            {problem.title}
          </Link>
        </h2>
        <p className="text-chat mt-1 mb-4">
          작업하던 파일은 그대로 있습니다. AI 도구에는 다시 로그인합니다.
        </p>
        <ButtonLink href={`/problems/${problem.id}/prepare`}>
          이어 풀기
        </ButtonLink>
      </div>
    </article>
  );
}
