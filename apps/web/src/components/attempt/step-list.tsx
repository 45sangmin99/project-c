import { IconCheck } from '@tabler/icons-react';
import { joinClassNames } from '@/lib/class-names';
import { TextButton } from '../ui/button';
import { Icon } from '../ui/icon';

export interface StepListItem {
  readonly title: string;
  readonly isDone: boolean;
  /** 건너뛴 것이 있을 때 제목 옆에 적는 말 */
  readonly note?: string;
  /** 마친 다음에도 다시 열어 바꿀 수 있는지 */
  readonly canReopen?: boolean;
}

interface StepListProps {
  readonly steps: readonly StepListItem[];
  readonly currentTitle: string;
  /** 다시 연 단계. 없으면 undefined다. */
  readonly openedTitle: string | undefined;
  readonly onOpen: (title: string) => void;
}

/** 전체 순서는 작게 보여 주고, 할 일은 옆에 한 단계만 크게 펼친다. */
export function StepList({
  steps,
  currentTitle,
  openedTitle,
  onOpen,
}: StepListProps) {
  return (
    <ol className="text-cell mt-3 grid gap-0.5">
      {steps.map(({ title, isDone, note, canReopen }, index) => {
        const isCurrent = title === currentTitle;
        return (
          <li
            key={title}
            aria-current={isCurrent ? 'step' : undefined}
            className="flex min-h-8 items-center gap-2.5"
          >
            <span
              aria-hidden="true"
              className={joinClassNames(
                'grid size-5 shrink-0 place-items-center rounded-control text-[0.75rem] font-bold tabular-nums',
                isDone && 'bg-(--done-bg) text-pass-ink',
                isCurrent && 'bg-blue-hover text-on-fill',
              )}
            >
              {isDone && !isCurrent ? (
                <Icon icon={IconCheck} size={13} />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={joinClassNames(
                isCurrent && 'font-semibold text-ink',
                !isDone && !isCurrent && 'text-muted',
              )}
            >
              {title}
              {isDone && <span className="sr-only"> 완료</span>}
            </span>
            {isDone && note !== undefined && (
              <span className="text-caption text-muted">{note}</span>
            )}
            {title === openedTitle ? (
              <span className="ms-auto font-medium text-ink">보는 중</span>
            ) : (
              isDone &&
              canReopen && (
                <TextButton
                  className="ms-auto"
                  aria-label={`${title} 바꾸기`}
                  onClick={() => onOpen(title)}
                >
                  바꾸기
                </TextButton>
              )
            )}
          </li>
        );
      })}
    </ol>
  );
}
