import { IconArrowRight, IconSparkles } from '@tabler/icons-react';
import Image from 'next/image';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import type { ProblemRecommendation } from './problem';
import schedule from './schedule.svg';

interface FeaturedProblemProps {
  readonly recommendation: ProblemRecommendation;
}

export function FeaturedProblem({ recommendation }: FeaturedProblemProps) {
  const { problem, reason } = recommendation;
  const { averageScore } = problem;
  return (
    <article className="relative flex min-w-0 flex-1 flex-col justify-between gap-6 overflow-hidden rounded-panel bg-(--sand) p-8 max-md:gap-5 max-md:p-5">
      <Image
        src={schedule}
        alt=""
        unoptimized
        className="pointer-events-none absolute top-1/2 right-[3%] h-auto w-[30%] max-w-[240px] -translate-y-1/2 max-md:top-3 max-md:right-3 max-md:w-[86px] max-md:translate-y-0 max-[365px]:w-[70px]"
      />
      <div className="relative md:w-[67%]">
        <p className="label-button flex items-center gap-1.5 font-bold text-blue-hover">
          <Icon icon={IconSparkles} size={18} />
          추천 문제
        </p>
        <h2 className="mt-3 text-[2rem] leading-[1.28] font-[760] tracking-[-0.035em] max-md:pe-[76px] max-md:text-[1.5rem] max-[365px]:pe-[60px] max-[365px]:text-[1.375rem]">
          {problem.title}
        </h2>
        <blockquote className="mt-2 text-base font-medium text-ink max-md:mt-5">
          “{problem.request}”
        </blockquote>
        <p className="text-cell mt-2 text-pretty leading-[1.65] text-muted">
          {reason}
        </p>
      </div>
      <div className="relative flex flex-wrap items-center gap-x-5 gap-y-3 max-md:flex-col-reverse max-md:items-stretch max-md:gap-4">
        <ButtonLink
          href={`/problems/${problem.id}`}
          variant="primary"
          size="large"
        >
          문제 보기 <Icon icon={IconArrowRight} size={18} />
        </ButtonLink>
        <ul className="text-cell flex flex-wrap items-center gap-2.5 tabular-nums *:not-first:border-s *:not-first:border-control-border *:not-first:ps-2.5 *:leading-none max-md:text-caption">
          <li>{problem.client}</li>
          <li>{problem.difficulty}</li>
          <li>{problem.timeLimitMinutes}분</li>
          <li>
            {averageScore === null ? '평균 없음' : `평균 ${averageScore}점`}
          </li>
        </ul>
      </div>
    </article>
  );
}
