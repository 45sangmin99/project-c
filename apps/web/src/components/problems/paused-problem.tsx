import { IconPlayerPause } from '@tabler/icons-react';
import Link from 'next/link';
import type { PracticeAttempt } from '../account/attempt';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import type { ProblemSummary } from './problem';

interface PausedProblemProps {
  readonly problem: ProblemSummary;
  readonly attempt?: PracticeAttempt;
}

export function PausedProblem({ problem, attempt }: PausedProblemProps) {
  return (
    <article className="flex w-[32%] min-w-[325px] flex-col justify-between gap-5 rounded-panel border border-divider bg-(--paper) p-7 max-lg:w-full max-lg:min-w-0 max-lg:flex-row max-lg:items-center max-md:flex-col max-md:items-stretch max-md:p-5">
      <div>
        <div className="label-button flex items-center justify-between gap-2 text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Icon icon={IconPlayerPause} size={16} /> 일시 중지
          </span>
          {attempt && (
            <strong className="text-blue-hover tabular-nums">
              {attempt.timeLimitMinutes - attempt.usedMinutes}분 남음
            </strong>
          )}
        </div>
        <h2 className="title-dialog mt-4">
          <Link
            href={`/problems/${problem.id}`}
            className="hover:text-blue-hover"
          >
            {problem.title}
          </Link>
        </h2>
        <p className="text-cell mt-2 text-pretty leading-[1.65] text-muted">
          작업하던 파일은 그대로 있어요. AI 도구에 다시 로그인하면 이어서 풀 수
          있어요.
        </p>
        {attempt && (
          <progress
            className="mt-5"
            value={attempt.usedMinutes}
            max={attempt.timeLimitMinutes}
            aria-label="풀이 시간"
          />
        )}
      </div>
      <ButtonLink href={`/problems/${problem.id}/prepare`} size="large">
        이어 풀기
      </ButtonLink>
    </article>
  );
}
