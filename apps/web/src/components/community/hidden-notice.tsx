import { IconLock } from '@tabler/icons-react';
import type { AttemptState } from '../attempt/attempt-status';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';

interface HiddenNoticeProps {
  /** 무엇을 가렸는지. 예: 답글 */
  readonly target: string;
  readonly problemId: string;
  readonly attemptState: AttemptState;
}

/** 숨은 조건이 들어 있어 제출한 사람에게만 보이는 글이나 답글의 자리 */
export function HiddenNotice({
  target,
  problemId,
  attemptState,
}: HiddenNoticeProps) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-3 rounded-control bg-soft px-[18px] py-4 max-md:grid-cols-[auto_minmax(0,1fr)] max-md:items-start">
      <Icon icon={IconLock} size={20} />
      <div>
        <strong className="block font-semibold text-ink">
          숨은 조건이 들어 있어 가린 {target}입니다
        </strong>
        <p className="text-chat mt-0.5">
          이 문제를 아직 제출하지 않아 보여 주지 않습니다. 제출하면 바로
          열립니다.
        </p>
      </div>
      <ButtonLink
        size="small"
        href={`/problems/${problemId}/prepare`}
        className="max-md:col-start-2 max-md:justify-self-start"
      >
        {attemptState === 'paused' ? '이어 풀기' : '응시 준비하기'}
      </ButtonLink>
    </div>
  );
}
