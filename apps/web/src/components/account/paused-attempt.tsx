import { IconPlayerPause } from '@tabler/icons-react';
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
      className="grid grid-cols-[minmax(0,1fr)_300px_auto] items-center gap-x-10 gap-y-[18px] rounded-panel border border-line px-[26px] py-6 max-lg:grid-cols-1"
    >
      <div>
        <p className="text-caption flex items-center gap-1.5 font-medium">
          <Icon icon={IconPlayerPause} size={15} />
          {date}에 멈춘 연습
        </p>
        <h2 id={`paused-${attempt.id}`} className="title-dialog my-[5px]">
          {title}
        </h2>
        <p className="text-cell">
          파일과 고객 대화가 그대로 있습니다. AI 도구에는 다시 로그인해야
          합니다.
        </p>
      </div>
      <div>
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
      <div>
        <ButtonLink
          href={`/problems/${problemId}/prepare`}
          variant="primary"
          size="large"
        >
          이어 풀기
        </ButtonLink>
      </div>
    </section>
  );
}
