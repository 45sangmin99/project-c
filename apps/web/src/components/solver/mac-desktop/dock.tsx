import { useEffect, type ReactNode } from 'react';
import Image from 'next/image';
import { motion, useMotionValue, type MotionValue } from 'motion/react';
import { LayoutGrid } from 'lucide-react';
import { DockItem, type DockPointer } from './dock-item';
import { dockState } from './dock-state';
import type { AppId } from '../windows';

const ACTIONS = {
  active: '최소화',
  background: '앞으로 가져오기',
  minimized: '복원',
  hidden: '다시 보기',
};

export interface DockProps<T extends AppId> {
  readonly reduced: boolean;
  readonly hidden: boolean;
  readonly stack: readonly string[];
  readonly minimized: readonly string[];
  readonly onMinimize: (app: T) => void;
  readonly onDesktop: () => void;
  readonly onTile?: () => void;
  readonly tiled: boolean;
  readonly onOpen: (app: T) => void;
  readonly onReview?: () => void;
  readonly locked?: (app: T) => boolean;
  readonly reviewDisabled?: boolean;
  readonly apps: readonly T[];
  readonly titles: Record<T, string>;
  readonly hints?: Record<T, string>;
  readonly shortLabels?: Partial<Record<T, string>>;
  readonly unread?: T;
  readonly artwork: (app: T) => ReactNode;
  readonly extraTool?: (props: {
    readonly reduced: boolean;
    readonly pointer: MotionValue<DockPointer>;
  }) => ReactNode;
}
export function Dock<T extends AppId>({
  reduced,
  hidden,
  stack,
  minimized,
  onMinimize,
  onDesktop,
  onTile,
  tiled,
  onOpen,
  onReview,
  locked,
  reviewDisabled,
  apps,
  titles,
  hints,
  artwork,
  extraTool,
  shortLabels,
  unread,
}: DockProps<T>) {
  const pointer = useMotionValue<DockPointer>(null);
  const motionProps = { pointer, reduced };
  useEffect(() => {
    const reset = () => pointer.set(null);
    window.addEventListener('resize', reset);
    window.addEventListener('blur', reset);
    return () => {
      reset();
      window.removeEventListener('resize', reset);
      window.removeEventListener('blur', reset);
    };
  }, [pointer, reduced]);
  return (
    <div className="yl-shelf pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center">
      <motion.nav
        className="yl-dock pointer-events-auto flex items-center px-2 py-2 md:py-3"
        onPointerMove={(event) => {
          if (
            !reduced &&
            event.pointerType === 'mouse' &&
            matchMedia(
              '(hover: hover) and (pointer: fine) and (width >= 701px) and (height >= 540px)',
            ).matches
          ) {
            pointer.set({ x: event.clientX, y: event.clientY });
          }
        }}
        onPointerLeave={() => pointer.set(null)}
        onPointerCancel={() => pointer.set(null)}
        aria-label="Dock"
        initial={{ opacity: 0, y: reduced ? 0 : '120%' }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          reduced
            ? { duration: 0.12 }
            : { delay: 0.16, type: 'spring', duration: 0.48, bounce: 0 }
        }
      >
        {apps.map((app) => {
          const state = dockState(app, stack, minimized, hidden);
          return (
            <DockItem
              {...motionProps}
              key={app}
              app={app}
              state={state}
              label={titles[app]}
              shortLabel={shortLabels?.[app]}
              unread={app === unread}
              disabled={locked?.(app)}
              hint={
                locked?.(app)
                  ? '문제 시작 후 사용 가능'
                  : state === 'closed'
                    ? hints?.[app]
                    : ACTIONS[state]
              }
              onClick={() =>
                state === 'active' ? onMinimize(app) : onOpen(app)
              }
            >
              {artwork(app)}
            </DockItem>
          );
        })}
        {onReview && (
          <DockItem
            {...motionProps}
            label="제출하기"
            dialog
            disabled={reviewDisabled}
            onClick={onReview}
          >
            <Image
              src="/yeoul/submit.svg"
              width={56}
              height={56}
              alt=""
              unoptimized
              draggable={false}
            />
          </DockItem>
        )}
        <div className="yl-dock-tools flex items-center">
          {onTile && (
            <DockItem
              {...motionProps}
              label="모아보기"
              hint={tiled ? '자유 배치로 돌아가기' : '열린 창 정렬'}
              pressed={tiled}
              disabled={hidden || (!stack.length && !tiled)}
              onClick={onTile}
            >
              <span className="yl-tile-icon grid size-full place-items-center text-on-fill">
                <LayoutGrid
                  className="size-3/5"
                  strokeWidth={2.2}
                  aria-hidden="true"
                />
              </span>
            </DockItem>
          )}
          {extraTool?.(motionProps)}
          <DockItem
            {...motionProps}
            label={hidden ? '창 복원' : '바탕화면 보기'}
            shortLabel={hidden ? '복원' : '바탕화면'}
            disabled={!stack.length}
            onClick={onDesktop}
          >
            <span className="yl-monitor block size-full" />
          </DockItem>
        </div>
      </motion.nav>
    </div>
  );
}
