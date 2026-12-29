import { IconArrowRight } from '@tabler/icons-react';
import { ProctoredPracticeLink } from '../attempt/proctored-practice-link';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BookmarkToggle } from './bookmark-toggle';
import type { ProblemDetails } from './problem';

const FACTS = [
  { name: 'AI 도구', value: '본인 계정의 Claude Code 또는 Codex' },
  { name: '도구 비용', value: '본인 계정에 청구됩니다' },
  { name: '고객', value: 'AI가 고객 역할을 합니다' },
];

interface AttemptConditionsProps {
  readonly problem: ProblemDetails;
  readonly workspace?: boolean;
  /** 이 서버에서 감독 기능을 쓸 수 있는지 */
  readonly canProctor: boolean;
}

/** 시작하기 전에 알아야 할 시간과 비용, 그리고 시작 버튼 */
export function AttemptConditions({
  problem,
  workspace,
  canProctor,
}: AttemptConditionsProps) {
  return (
    <section
      aria-label="응시 조건"
      className="rounded-panel border border-divider bg-(--paper) p-7 max-md:p-5"
    >
      <p className="text-cell">제한 시간</p>
      <p className="mt-0.5 mb-[18px] text-[2.75rem] leading-[1.2] font-[740] tracking-[-0.04em] text-ink tabular-nums">
        <span className="home-highlight">{problem.timeLimitMinutes}분</span>
      </p>
      <dl>
        {(workspace
          ? [{ name: 'AI 도구', value: '본인 계정의 Antigravity' }, FACTS[1]]
          : FACTS
        ).map(({ name, value }) => (
          <div
            key={name}
            className="text-cell grid grid-cols-[84px_minmax(0,1fr)] gap-3 border-t border-line-row py-[13px]"
          >
            <dt>{name}</dt>
            <dd className="font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 grid gap-[9px]">
        <ButtonLink
          href={`/problems/${problem.id}/${workspace ? 'solve' : 'prepare'}`}
          variant="primary"
          size="large"
        >
          {workspace
            ? '응시하기'
            : problem.state === 'paused'
              ? '이어 풀기'
              : '응시 준비하기'}
          <Icon icon={IconArrowRight} size={17} />
        </ButtonLink>
        {canProctor && <ProctoredPracticeLink problemId={problem.id} />}
        <BookmarkToggle />
      </div>
      <p className="text-caption mt-3.5">
        준비하고 로그인하는 동안에는 시간이 흐르지 않습니다.
      </p>
    </section>
  );
}
