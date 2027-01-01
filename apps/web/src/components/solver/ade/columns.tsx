import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useState,
} from 'react';
import { type Column, useWork } from './ade-context';
import { joinClasses } from './join-classes';
import { LeftColumn } from './left-column';
import { RightColumn } from './right-column';
import { Stage } from './stage';

const MIN = { left: 260, right: 300 };
const MAX_SHARE = 0.36;

interface ColumnsProps {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly column: Column;
}

export function Columns({ ref, column }: ColumnsProps) {
  const { folded } = useWork();
  const [widths, setWidths] = useState({ left: 340, right: 380 });
  const resize = (side: 'left' | 'right') => (width: number) =>
    setWidths((current) => ({
      ...current,
      [side]: Math.round(
        Math.min(
          Math.max(width, MIN[side]),
          Math.max(MIN[side], window.innerWidth * MAX_SHARE),
        ),
      ),
    }));
  return (
    <main className="flex min-h-0 flex-1">
      <Side
        side="left"
        name="문제와 세션"
        width={widths.left}
        onWidth={resize('left')}
        isFolded={folded.left}
        isShown={column === 'left'}
      >
        <LeftColumn />
      </Side>
      <section
        aria-label="작업"
        className={joinClasses(
          'min-w-0 flex-1 flex-col',
          column === 'center' ? 'flex' : 'flex max-lg:hidden',
        )}
      >
        <Stage ref={ref} />
      </section>
      <Side
        side="right"
        name="채팅과 파일"
        width={widths.right}
        onWidth={resize('right')}
        isFolded={folded.right}
        isShown={column === 'right'}
      >
        <RightColumn />
      </Side>
    </main>
  );
}

interface SideProps {
  readonly side: 'left' | 'right';
  readonly name: string;
  readonly width: number;
  readonly onWidth: (width: number) => void;
  readonly isFolded: boolean;
  /** 좁은 화면에서 고른 칸인지 */
  readonly isShown: boolean;
  readonly children: ReactNode;
}

function Side({
  side,
  name,
  width,
  onWidth,
  isFolded,
  isShown,
  children,
}: SideProps) {
  const isLeft = side === 'left';
  const size: CSSProperties & Record<'--side-width', string> = {
    '--side-width': width + 'px',
  };
  return (
    <section
      aria-label={name}
      style={size}
      className={joinClasses(
        'relative min-w-0 flex-col bg-(--ade-side) max-lg:flex-1 lg:w-(--side-width) lg:max-w-[36vw] lg:shrink-0',
        isLeft ? 'lg:border-r' : 'lg:border-l',
        'border-(--ade-line)',
        isShown ? 'flex' : 'flex max-lg:hidden',
        isFolded && 'lg:hidden',
      )}
    >
      {children}
      <div
        role="separator"
        tabIndex={0}
        aria-label={isLeft ? '왼쪽 칸 너비' : '오른쪽 칸 너비'}
        aria-orientation="vertical"
        aria-valuenow={width}
        aria-valuemin={MIN[side]}
        className={joinClasses(
          'absolute inset-y-0 z-5 w-2 cursor-col-resize touch-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 hover:after:bg-(--ade-blue) focus-visible:outline-none focus-visible:after:bg-(--ade-blue) max-lg:hidden',
          isLeft ? '-right-1' : '-left-1',
        )}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            onWidth(isLeft ? event.clientX : window.innerWidth - event.clientX);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            const step = event.key === 'ArrowRight' ? 16 : -16;
            onWidth(width + (isLeft ? step : -step));
          }
        }}
      />
    </section>
  );
}
