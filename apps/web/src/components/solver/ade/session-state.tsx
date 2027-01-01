import { joinClasses } from './join-classes';
import type { SessionStatus } from './sessions-state';

const states = {
  idle: { name: '대기 중', look: 'border-2 border-(--ade-muted)' },
  running: { name: '동작 중', look: 'animate-pulse bg-(--ade-run)' },
  waiting: { name: '확인 필요', look: 'rounded-[2px] bg-(--ade-warn-line)' },
};

export const statusNames: Readonly<Record<SessionStatus, string>> = {
  idle: states.idle.name,
  running: states.running.name,
  waiting: states.waiting.name,
};

interface SessionStateProps {
  readonly state: SessionStatus;
  /** 이름은 화면 낭독기에만 들려준다. */
  readonly isQuiet?: boolean;
}

/** 세션의 상태. 글씨를 숨겨도 구별되도록 색과 모양을 함께 바꾼다. */
export function SessionState({ state, isQuiet = false }: SessionStateProps) {
  const { name, look } = states[state];
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <span className={joinClasses('size-2 rounded-full', look)} />
      <span className={isQuiet ? 'visually-hidden' : undefined}>{name}</span>
    </span>
  );
}
