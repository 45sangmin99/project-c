import { IconArrowRight, IconPlayerPause } from '@tabler/icons-react';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import type { PracticeAttempt } from './attempt';

interface PausedAttemptProps {
  readonly attempt: PracticeAttempt;
}

export function PausedAttempt({ attempt }: PausedAttemptProps) {
  const { problemId, title, date, timeLimitMinutes, usedMinutes } = attempt;
  return (
    <section
      aria-labelledby={`paused-${attempt.id}`}
      className="grid grid-cols-[minmax(0,1fr)_270px_auto] items-center gap-x-10 gap-y-5 rounded-panel bg-(--sand) p-8 max-lg:grid-cols-[minmax(0,1fr)_auto] max-md:grid-cols-1 max-md:p-5"
    >
      <div>
        <p className="label-button flex items-center gap-1.5 font-semibold text-blue-hover">
          <Icon icon={IconPlayerPause} size={15} />
          {date}에 멈춘 연습
        </p>
        <h2
          id={`paused-${attempt.id}`}
          className="title-page mt-2 mb-1.5 max-md:title-dialog"
        >
          {title}
        </h2>
        <p className="text-cell">
          파일과 고객 대화는 저장했어요. AI 도구에는 다시 로그인해 주세요.
        </p>
      </div>
      <div className="[--track:var(--divider)] max-lg:row-start-2 max-md:row-auto">
        <p className="text-cell mb-2 flex justify-between gap-3 tabular-nums">
          <strong className="font-bold text-ink">
            {timeLimitMinutes - usedMinutes}분 남음
          </strong>
          {timeLimitMinutes}분 중 {usedMinutes}분 사용
        </p>
        <progress
          value={usedMinutes}
          max={timeLimitMinutes}
          aria-hidden="true"
        />
      </div>
      <div className="grid max-lg:row-span-2 max-md:row-auto">
        <ButtonLink
          href={`/problems/${problemId}/prepare`}
          variant="primary"
          size="large"
        >
          이어 풀기 <Icon icon={IconArrowRight} size={18} />
        </ButtonLink>
      </div>
    </section>
  );
}
