import { IconArrowRight } from '@tabler/icons-react';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import type { ProblemRecommendation } from './problem';

interface FeaturedProblemProps {
  readonly recommendation: ProblemRecommendation;
}

/** 나에게 맞는 문제 하나. 목록 화면에서 짙은 면은 이것뿐이다. */
export function FeaturedProblem({ recommendation }: FeaturedProblemProps) {
  const { problem, reason } = recommendation;
  const { averageScore } = problem;
  return (
    <article className="flex flex-col justify-between gap-11 rounded-panel bg-ink px-11 pt-[42px] pb-9 text-line max-md:gap-8 max-md:px-[22px] max-md:pt-7 max-md:pb-6">
      <div>
        <blockquote className="max-w-[15em] text-[2.875rem] leading-[1.36] font-[720] tracking-[-0.04em] text-balance text-on-fill max-lg:text-[2.25rem] max-md:text-[1.8125rem]">
          “{problem.request}”
        </blockquote>
        <p className="label-nav mt-4">{problem.client}</p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <div className="max-w-[480px] flex-[1_1_340px]">
          <h2 className="title-part text-on-fill">{problem.title}</h2>
          <ul className="text-cell mt-1 flex flex-wrap items-center gap-2.5 tabular-nums *:not-first:border-s *:not-first:border-dim *:not-first:ps-2.5 *:leading-none">
            <li>{problem.difficulty}</li>
            <li>{problem.timeLimitMinutes}분</li>
            <li>
              {averageScore === null ? '평균 없음' : `평균 ${averageScore}점`}
            </li>
          </ul>
          <p className="text-chat mt-3.5">{reason}</p>
        </div>
        <ButtonLink
          href={`/problems/${problem.id}`}
          variant="primary"
          size="large"
        >
          문제 보기
          <Icon icon={IconArrowRight} size={17} />
        </ButtonLink>
      </div>
    </article>
  );
}
