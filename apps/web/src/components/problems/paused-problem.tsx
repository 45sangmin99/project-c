import { IconArrowRight } from '@tabler/icons-react';
import Link from 'next/link';
import type { CatalogEntry } from '@/lib/practice-catalog';
import { AttemptStatus, type AttemptState } from '../attempt/attempt-status';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';

interface PausedProblemProps {
  readonly problem: CatalogEntry;
  readonly state: AttemptState;
}

export function PausedProblem({ problem, state }: PausedProblemProps) {
  const href = '/problems/' + problem.id;
  const submitted = state === 'submitted';
  return (
    <article className="flex min-w-0 flex-1 basis-[32%] flex-col justify-between gap-5 rounded-panel border border-divider bg-(--paper) p-7 not-only:lg:max-w-[36%] not-only:lg:min-w-[325px] max-lg:flex-row max-lg:items-center max-md:flex-col max-md:items-stretch max-md:p-5">
      <div>
        <AttemptStatus state={state} />
        <h2 className="title-dialog mt-4">
          <Link href={href} className="hover:text-blue-hover">
            {problem.title}
          </Link>
        </h2>
        <p className="text-cell mt-2 text-pretty leading-[1.65] text-muted">
          {submitted
            ? '파일을 제출했어요. 풀이 과정에 관한 질문에 답해 주세요.'
            : '이 브라우저에 저장한 파일을 열고 작업을 이어갈 수 있어요.'}
        </p>
      </div>
      <ButtonLink
        href={href + (submitted ? '/questions' : '/solve')}
        size="large"
        prefetch={false}
      >
        {submitted ? '제출 후 질문에 답하기' : '이어 풀기'}
        <Icon icon={IconArrowRight} size={18} />
      </ButtonLink>
    </article>
  );
}
