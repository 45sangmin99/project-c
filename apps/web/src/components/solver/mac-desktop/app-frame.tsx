import {
  useLayoutEffect,
  useState,
  type RefObject,
  type ReactNode,
} from 'react';
import { motion, useDragControls } from 'motion/react';
import { Maximize2, Minimize2, Minus, PanelLeft, X } from 'lucide-react';
import type { AppId, Bounds } from '../windows';
import { EDGES } from './window-resize';
import { useWindowResize } from './use-window-resize';
import { WINDOW_EASE, WINDOW_TIMING } from './motion-timing';

export interface SidebarState {
  readonly sidebarOpen: boolean;
  readonly closeDrawer: () => void;
}

export interface AppFrameProps {
  readonly area: RefObject<HTMLDivElement | null>;
  readonly saved?: Bounds;
  readonly onPlace: (bounds: Bounds) => void;
  readonly app: AppId;
  readonly title: string;
  readonly caption: ReactNode;
  readonly tile?: string;
  readonly sidebarInTiles?: boolean;
  readonly placement?: Bounds;
  readonly hasCustomTools?: boolean;
  readonly compact: boolean;
  readonly layer: number;
  readonly active: boolean;
  readonly enlarged: boolean;
  readonly reduced: boolean;
  readonly children: ReactNode | ((state: SidebarState) => ReactNode);
  readonly onFocus: () => void;
  readonly onClose: (minimize: boolean) => void;
  readonly onZoom: () => void;
}

export function AppFrame({
  area,
  saved,
  onPlace,
  app,
  title,
  caption,
  placement,
  hasCustomTools,
  tile,
  sidebarInTiles = false,
  compact,
  layer,
  active,
  enlarged,
  reduced,
  children,
  onFocus,
  onClose,
  onZoom,
}: AppFrameProps) {
  const individual =
    typeof children === 'function' && (!tile || enlarged || sidebarInTiles);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const needsDrawer = compact || narrow;
  const sidebarOpen =
    individual && (needsDrawer ? drawer && active : !collapsed);
  const dragControls = useDragControls();
  const enabled = !tile && !compact && !enlarged;
  const resize = useWindowResize({
    area,
    saved,
    placement,
    enabled,
    app,
    onPlace,
  });
  const { frameRef } = resize;
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame || !individual || compact) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      setNarrow(entry.contentRect.width < 600);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [frameRef, individual, compact]);
  const animateLayout = !reduced && !resize.resizing && !resize.placing;

  return (
    <motion.div
      className="yl-frame yl-glass-window absolute flex flex-col"
      ref={frameRef}
      data-window={app}
      data-movable={enabled}
      data-tile={tile}
      data-sized={resize.custom}
      data-resizing={resize.resizing}
      data-active={active}
      data-enlarged={enlarged}
      inert={layer < 0}
      style={{ zIndex: layer + 1, ...resize.style }}
      layout={animateLayout}
      initial={false}
      transition={
        reduced
          ? { duration: 0.1 }
          : { duration: WINDOW_TIMING.layout, ease: WINDOW_EASE }
      }
      role="region"
      tabIndex={-1}
      aria-label={title}
      onPointerDownCapture={(event) => {
        if (
          needsDrawer &&
          drawer &&
          event.target instanceof Element &&
          event.target.closest('.yl-pane') &&
          !event.target.closest('.yl-rail')
        ) {
          setDrawer(false);
        }
        onFocus();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && drawer) {
          setDrawer(false);
        }
      }}
      onBlur={(event) => {
        if (drawer && !event.currentTarget.contains(event.relatedTarget)) {
          setDrawer(false);
        }
      }}
      onFocusCapture={onFocus}
      drag={enabled && !resize.resizing}
      dragConstraints={area}
      onDragEnd={resize.onDragEnd}
      dragControls={dragControls}
      dragListener={false}
      dragMomentum={false}
      dragElastic={0}
    >
      <motion.div
        layout={animateLayout ? 'position' : false}
        className="yl-title yl-bar label-button relative flex shrink-0 touch-none items-center justify-center gap-2"
        onDoubleClick={(event) => {
          if (
            event.target instanceof Element &&
            !event.target.closest('button') &&
            !compact
          ) {
            onZoom();
          }
        }}
        onPointerDown={(event) => {
          if (
            event.target instanceof Element &&
            !event.target.closest('button') &&
            enabled
          ) {
            dragControls.start(event);
          }
        }}
      >
        <div className="yl-lights absolute left-2 flex">
          <button aria-label={title + ' 닫기'} onClick={() => onClose(false)}>
            <X size={16} />
          </button>
          <button aria-label={title + ' 최소화'} onClick={() => onClose(true)}>
            <Minus size={16} />
          </button>
          <button
            aria-label={title + ' 확대 또는 복원'}
            aria-pressed={enlarged}
            onClick={onZoom}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path
                fill="currentColor"
                d={enlarged ? 'M7 1v6H1Zm2 14V9h6Z' : 'M2 8V2h6Zm12 0v6H8Z'}
              />
            </svg>
          </button>
        </div>
        {caption}
        <div className="yl-tools absolute right-1 flex">
          {individual && (
            <button
              className="yl-subtle grid size-icon-button place-items-center"
              aria-label={title + ' 사이드바'}
              aria-expanded={sidebarOpen}
              onClick={() =>
                needsDrawer ? setDrawer(!drawer) : setCollapsed(!collapsed)
              }
            >
              <PanelLeft size={16} />
            </button>
          )}
          {!compact && !hasCustomTools && (
            <button
              className="yl-subtle grid size-icon-button place-items-center"
              aria-label={title + (enlarged ? ' 원래 크기로' : ' 크게 보기')}
              onClick={onZoom}
            >
              {enlarged ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          )}
        </div>
      </motion.div>
      {typeof children === 'function'
        ? children({ sidebarOpen, closeDrawer: () => setDrawer(false) })
        : children}
      {enabled &&
        EDGES.map((edge) => (
          <span
            key={edge}
            aria-hidden="true"
            className="yl-resize absolute touch-none select-none"
            data-edge={edge}
            {...resize.handleProps(edge)}
          />
        ))}
    </motion.div>
  );
}
