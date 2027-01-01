import {
  type RefObject,
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useWork } from './ade-context';
import { joinClasses } from './join-classes';
import {
  type Gutter,
  MIN_SPLIT_HEIGHT,
  MIN_SPLIT_WIDTH,
  placePanes,
  type Rect,
} from './layout';
import { PaneView } from './pane-view';

const percent = (value: number) => value * 100 + '%';
const style = (rect: Rect) => ({
  left: percent(rect.left),
  top: percent(rect.top),
  width: percent(rect.width),
  height: percent(rect.height),
});

/** 가운데의 크기. 좁아서 더 나눌 수 없는지 알아야 한다. */
function useSize(ref: RefObject<HTMLElement | null>) {
  const watch = useCallback(
    (notify: () => void) => {
      const observer = new ResizeObserver(notify);
      if (ref.current) {
        observer.observe(ref.current);
      }
      return () => observer.disconnect();
    },
    [ref],
  );
  const size = useSyncExternalStore(
    watch,
    () => `${ref.current?.clientWidth ?? 0}x${ref.current?.clientHeight ?? 0}`,
    () => '0x0',
  );
  const [width, height] = size.split('x').map(Number);
  return { width, height };
}

/** 칸을 나무 모양으로 겹치지 않고 나란히 둔 채 자리만 바꾼다. 나누거나 옮겨도 화면이 새로 만들어지지 않는다. */
export function Stage({
  ref,
}: {
  readonly ref: RefObject<HTMLDivElement | null>;
}) {
  const { layout, dispatch, folded, toggleSide } = useWork();
  const { width, height } = useSize(ref);
  const { panes, gutters } = useMemo(() => placePanes(layout), [layout]);
  const [dragged, setDragged] = useState<string | null>(null);
  // 접은 왼쪽 칸을 펴는 버튼은 왼쪽 위 칸에, 오른쪽 칸은 오른쪽 위 칸에 둔다.
  const corners = useMemo(() => {
    const rects = [...panes].filter(([, rect]) => rect.top < 0.001);
    return {
      left: rects.find(([, rect]) => rect.left < 0.001)?.[0],
      right: rects.find(([, rect]) => rect.left + rect.width > 0.999)?.[0],
    };
  }, [panes]);
  return (
    <div ref={ref} className="relative min-h-0 flex-1 overflow-hidden">
      {layout.panes.map((pane) => {
        const rect = panes.get(pane.id);
        const isFocused = layout.focus === pane.id;
        return (
          <div
            key={pane.id}
            style={rect ? style(rect) : undefined}
            className={joinClasses(
              'absolute flex flex-col overflow-hidden bg-(--ade-bg)',
              !rect && 'hidden',
              // 휴대폰 폭에서는 고른 칸만 전체로 보인다.
              isFocused
                ? 'max-md:inset-0! max-md:flex! max-md:h-full! max-md:w-full!'
                : 'max-md:hidden!',
            )}
          >
            <PaneView
              pane={pane}
              isFocused={isFocused}
              isAlone={layout.panes.length === 1}
              isZoomed={layout.zoom === pane.id}
              canSplit={{
                row:
                  !layout.zoom && (rect?.width ?? 0) * width >= MIN_SPLIT_WIDTH,
                column:
                  !layout.zoom &&
                  (rect?.height ?? 0) * height >= MIN_SPLIT_HEIGHT,
              }}
              dragged={dragged}
              onDrag={setDragged}
              unfoldLeft={
                folded.left && corners.left === pane.id
                  ? () => toggleSide('left')
                  : undefined
              }
              unfoldRight={
                folded.right && corners.right === pane.id
                  ? () => toggleSide('right')
                  : undefined
              }
            />
          </div>
        );
      })}
      {gutters.map((gutter) => (
        <GutterBar
          key={gutter.id}
          gutter={gutter}
          stage={ref}
          onRatio={(ratio) =>
            dispatch({ type: 'resize', split: gutter.id, ratio })
          }
        />
      ))}
    </div>
  );
}

function GutterBar({
  gutter: { direction, ratio, area },
  stage,
  onRatio,
}: {
  readonly gutter: Gutter;
  readonly stage: RefObject<HTMLDivElement | null>;
  readonly onRatio: (ratio: number) => void;
}) {
  const isRow = direction === 'row';
  const isDragging = useRef(false);
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="칸 크기"
      aria-orientation={isRow ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuemin={25}
      aria-valuemax={75}
      style={
        isRow
          ? {
              left: percent(area.left + area.width * ratio),
              top: percent(area.top),
              height: percent(area.height),
            }
          : {
              top: percent(area.top + area.height * ratio),
              left: percent(area.left),
              width: percent(area.width),
            }
      }
      className={joinClasses(
        'absolute z-4 touch-none before:absolute before:bg-(--ade-line) hover:before:bg-(--ade-blue) focus-visible:outline-none focus-visible:before:bg-(--ade-blue) max-md:hidden',
        isRow
          ? '-ml-1 w-2 cursor-col-resize before:inset-y-0 before:left-1 before:w-px'
          : '-mt-1 h-2 cursor-row-resize before:inset-x-0 before:top-1 before:h-px',
      )}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        isDragging.current = true;
      }}
      onLostPointerCapture={() => {
        isDragging.current = false;
      }}
      onPointerMove={(event) => {
        const box = stage.current?.getBoundingClientRect();
        if (!isDragging.current || !box) {
          return;
        }
        onRatio(
          isRow
            ? ((event.clientX - box.left) / box.width - area.left) / area.width
            : ((event.clientY - box.top) / box.height - area.top) / area.height,
        );
      }}
      onKeyDown={(event) => {
        const step = {
          ArrowLeft: -0.04,
          ArrowUp: -0.04,
          ArrowRight: 0.04,
          ArrowDown: 0.04,
        }[event.key];
        if (step) {
          event.preventDefault();
          onRatio(ratio + step);
        }
      }}
    />
  );
}
