import { useRef, type ReactNode, type RefObject } from 'react';
import {
  motion,
  useMotionValueEvent,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { dockProximity, type dockState } from './dock-state';
import type { AppId } from '../windows';

export type DockPointer = { readonly x: number; readonly y: number } | null;

interface DockItemProps {
  readonly pointer: MotionValue<DockPointer>;
  readonly reduced: boolean;
  readonly label: string;
  readonly unread?: boolean;
  readonly shortLabel?: string;
  readonly hint?: string;
  readonly app?: AppId;
  readonly state?: ReturnType<typeof dockState>;
  readonly disabled?: boolean;
  readonly dialog?: boolean;
  readonly pressed?: boolean;
  readonly popoverTarget?: string;
  readonly buttonRef?: RefObject<HTMLButtonElement | null>;
  readonly onClick?: () => void;
  readonly children: ReactNode;
}

export function DockItem({
  pointer,
  reduced,
  label,
  shortLabel,
  unread,
  hint,
  app,
  state,
  disabled,
  dialog,
  pressed,
  popoverTarget,
  buttonRef,
  onClick,
  children,
}: DockItemProps) {
  const localRef = useRef<HTMLButtonElement>(null);
  const ref = buttonRef ?? localRef;
  const emphasis = useSpring(0, { stiffness: 680, damping: 37, mass: 0.5 });
  const scale = useTransform(emphasis, [0, 1], [1, 1.1]);
  const lift = useTransform(emphasis, [0, 1], [0, -2.5]);

  useMotionValueEvent(pointer, 'change', (position) => {
    if (!ref.current || !position || disabled || reduced) {
      emphasis.set(0);
      return;
    }
    const { left, top, width, height } = ref.current.getBoundingClientRect();
    if (!width || !height) {
      return;
    }
    const x = (position.x - left) / width - 0.5;
    const y = (position.y - top) / height - 0.5;
    emphasis.set(dockProximity(x, y));
  });

  return (
    <button
      type="button"
      ref={ref}
      popoverTarget={popoverTarget}
      data-dock={app}
      data-state={state}
      className="yl-app relative flex flex-col items-center gap-1"
      aria-label={label}
      aria-description={unread ? '읽지 않은 메시지 1개' : hint}
      aria-pressed={app ? state === 'active' : pressed}
      aria-haspopup={dialog ? 'dialog' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <span
        aria-hidden="true"
        className="yl-tip text-caption absolute whitespace-nowrap px-2.5 py-0.5"
      >
        {pressed ? hint : label}
        {state === 'closed' && hint && ' · ' + hint}
      </span>
      <motion.span
        className="yl-art pointer-events-none size-10 md:size-14"
        style={reduced ? undefined : { y: lift, scale }}
        aria-hidden="true"
      >
        {children}
      </motion.span>
      <span className="yl-label label-button text-on-fill">
        {shortLabel ?? label}
      </span>
      {state && state !== 'closed' && (
        <span className="yl-dot absolute size-1 rounded-round" />
      )}
    </button>
  );
}
