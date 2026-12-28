import {
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';
import { useMotionValue } from 'motion/react';
import {
  minimumHeight,
  type AppId,
  MIN_WIDTH,
  type Bounds,
  type Size,
} from '../windows';
import { fitWindow, resizeWindow, type Edge } from './window-resize';

interface ResizeOptions {
  readonly area: RefObject<HTMLDivElement | null>;
  readonly saved?: Bounds;
  readonly placement?: Bounds;
  readonly enabled: boolean;
  readonly app: AppId;
  readonly onPlace: (bounds: Bounds) => void;
}

interface Gesture {
  readonly pointer: number;
  readonly edge: Edge;
  readonly area: Size;
  readonly start: Bounds;
  readonly clientX: number;
  readonly clientY: number;
  moved: boolean;
}

export function useWindowResize({
  area,
  saved,
  placement,
  enabled,
  app,
  onPlace,
}: ResizeOptions) {
  const frameRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [resizing, setResizing] = useState(false);
  const [placing, setPlacing] = useState(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const left = useMotionValue(0);
  const top = useMotionValue(0);
  const width = useMotionValue(0);
  const height = useMotionValue(0);
  const [size, setSize] = useState<Size>();
  const bounds =
    placement ??
    (enabled && saved ? (size ? fitWindow(saved, size) : saved) : undefined);
  const managed = placement !== undefined;

  useLayoutEffect(() => {
    const surface = area.current;
    if (!surface || managed) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      gestureRef.current = null;
      setResizing(false);
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    observer.observe(surface);
    return () => observer.disconnect();
  }, [area, managed]);

  useLayoutEffect(() => {
    if (!enabled) {
      gestureRef.current = null;
      setResizing(false);
      x.jump(0);
      y.jump(0);
    }
  }, [enabled, x, y]);

  useLayoutEffect(() => {
    if (placing) {
      setPlacing(false);
    }
  }, [placing]);

  function measure() {
    const frame = frameRef.current;
    const surface = area.current;
    if (!frame || !surface) {
      return;
    }
    const box = frame.getBoundingClientRect();
    const rect = surface.getBoundingClientRect();
    const start = fitWindow(
      {
        x: box.left - rect.left,
        y: box.top - rect.top,
        width: box.width,
        height: box.height,
      },
      rect,
    );
    return { start, area: rect };
  }

  function saveDrag() {
    const measured = measure();
    if (enabled && measured) {
      setPlacing(true);
      x.jump(0);
      y.jump(0);
      onPlace(measured.start);
    }
  }

  function begin(event: PointerEvent<HTMLElement>, edge: Edge) {
    if (
      !enabled ||
      !event.isPrimary ||
      event.button !== 0 ||
      gestureRef.current
    ) {
      return;
    }
    const measured = measure();
    if (!measured) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      pointer: event.pointerId,
      edge,
      ...measured,
      clientX: event.clientX,
      clientY: event.clientY,
      moved: false,
    };
  }

  function update(event: PointerEvent<HTMLElement>) {
    const current = gestureRef.current;
    if (!current || current.pointer !== event.pointerId) {
      return;
    }
    const { start, edge, area, clientX, clientY } = current;
    const delta = { x: event.clientX - clientX, y: event.clientY - clientY };
    if (!current.moved) {
      if (!delta.x && !delta.y) {
        return;
      }
      current.moved = true;
      setResizing(true);
    }
    const box = resizeWindow({
      start,
      edge,
      area,
      delta,
      minimum: { width: MIN_WIDTH, height: minimumHeight(app) },
    });
    left.set(box.x);
    top.set(box.y);
    width.set(box.width);
    height.set(box.height);
  }

  function finish(event: PointerEvent<HTMLElement>) {
    const current = gestureRef.current;
    if (!current || current.pointer !== event.pointerId) {
      return;
    }
    if (event.type === 'pointerup') {
      update(event);
    }
    gestureRef.current = null;
    if (current.moved) {
      setResizing(false);
      onPlace({
        x: left.get(),
        y: top.get(),
        width: width.get(),
        height: height.get(),
      });
    }
  }

  return {
    frameRef,
    custom: (!managed && !!bounds) || resizing,
    resizing,
    placing,
    style: {
      x,
      y,
      left: resizing ? left : bounds?.x,
      top: resizing ? top : bounds?.y,
      width: resizing ? width : bounds?.width,
      height: resizing ? height : bounds?.height,
    },
    onDragEnd: saveDrag,
    handleProps: (edge: Edge) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => begin(event, edge),
      onPointerMove: update,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    }),
  };
}
