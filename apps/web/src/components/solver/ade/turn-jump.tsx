import { useState } from 'react';
import { joinClasses } from './join-classes';
import type { Turn } from './turns';

interface TurnJumpProps {
  readonly turns: readonly Turn[];
  readonly now: string | null;
  readonly onJump: (key: string) => void;
}

/** 왼쪽의 대화 바로가기. 막대 하나가 요청 하나다. */
export function TurnJump({ turns, now, onJump }: TurnJumpProps) {
  const [near, setNear] = useState<number | null>(null);
  if (turns.length < 2) {
    return null;
  }
  const label = (turn: Turn) => turn.text || turn.files.join(', ');
  return (
    <>
      <nav
        aria-label="대화 바로가기"
        onPointerLeave={() => setNear(null)}
        onBlur={() => setNear(null)}
        className="absolute top-1/2 left-2 z-3 flex max-h-[60%] -translate-y-1/2 flex-col overflow-y-auto [scrollbar-width:none] max-lg:hidden"
      >
        {turns.map((turn, index) => (
          <button
            key={turn.key}
            type="button"
            aria-label={`${index + 1}번째 요청: ${label(turn)}`}
            aria-current={turn.key === now}
            onClick={() => onJump(turn.key)}
            onPointerEnter={() => setNear(index)}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) {
                setNear(index);
              }
            }}
            className="group flex h-4 w-7 shrink-0 items-center"
          >
            <span
              className={joinClasses(
                'h-0.75 rounded-[2px] transition-[width] group-hover:bg-(--ade-ink)',
                turn.key === now
                  ? 'w-4.5 bg-(--ade-blue)'
                  : 'w-2.5 bg-(--ade-line-strong)',
                near === index && 'w-5!',
              )}
            />
          </button>
        ))}
      </nav>
      {near !== null && turns[near] && (
        <Peek index={near} count={turns.length} text={label(turns[near])} />
      )}
    </>
  );
}

function Peek({
  index,
  count,
  text,
}: {
  readonly index: number;
  readonly count: number;
  readonly text: string;
}) {
  return (
    <div
      aria-hidden
      style={{ top: `calc(50% + ${(index - (count - 1) / 2) * 16}px)` }}
      className="pointer-events-none absolute left-10 z-3 line-clamp-4 w-65 -translate-y-1/2 rounded-[12px] border border-(--ade-line-strong) bg-(--ade-bg) px-3 py-2 text-(length:--ade-m) shadow-(--ade-shadow)"
    >
      {text}
    </div>
  );
}
