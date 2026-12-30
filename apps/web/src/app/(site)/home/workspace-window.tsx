'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import styles from './workspace-window.module.css';

type Size = { width: number; height: number };
type Box = Size & { x: number; y: number };
type Props = {
  kind: string;
  title: string;
  box: Box;
  active: boolean;
  z: number;
  onFocus: () => void;
  onClose: (keyboard: boolean) => void;
  onBox: (rect: Box) => void;
  children: ReactNode;
};

const EDGES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
type Handle = 'move' | (typeof EDGES)[number];
type Drag = {
  pointerId: number;
  handle: Handle;
  x: number;
  y: number;
  start: Box;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function adjust(
  box: Box,
  bounds: Size,
  handle: Handle,
  dx: number,
  dy: number,
): Box {
  const minWidth = Math.min(250, bounds.width);
  const minHeight = Math.min(260, bounds.height);
  const width = clamp(box.width, minWidth, bounds.width);
  const height = clamp(box.height, minHeight, bounds.height);
  const x = clamp(box.x, 0, bounds.width - width);
  const y = clamp(box.y, 0, bounds.height - height);
  if (handle === 'move') {
    return {
      x: clamp(x + dx, 0, bounds.width - width),
      y: clamp(y + dy, 0, bounds.height - height),
      width,
      height,
    };
  }

  // 모서리를 움직여도 반대쪽 변은 같은 위치에 남긴다.
  const left = handle.includes('w')
    ? clamp(x + dx, 0, x + width - minWidth)
    : x;
  const top = handle.includes('n')
    ? clamp(y + dy, 0, y + height - minHeight)
    : y;
  const right = handle.includes('e')
    ? clamp(x + width + dx, x + minWidth, bounds.width)
    : x + width;
  const bottom = handle.includes('s')
    ? clamp(y + height + dy, y + minHeight, bounds.height)
    : y + height;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function WorkspaceWindow({
  kind,
  title,
  box,
  active,
  z,
  onFocus,
  onClose,
  onBox,
  children,
}: Props) {
  const windowRef = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const [bounds, setBounds] = useState<Size>();
  const [preview, setPreview] = useState<Box>();
  const rect = bounds ? adjust(preview ?? box, bounds, 'move', 0, 0) : box;
  useLayoutEffect(() => {
    const desktop = windowRef.current?.parentElement;
    if (!desktop) {
      return;
    }
    const measure = () => {
      setBounds({ width: desktop.clientWidth, height: desktop.clientHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(desktop);
    return () => observer.disconnect();
  }, []);

  function begin(event: PointerEvent<HTMLElement>, handle: Handle) {
    if (!event.isPrimary || event.button !== 0 || drag.current || !bounds) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      handle,
      start: rect,
      x: event.clientX,
      y: event.clientY,
    };
    setPreview(rect);
  }

  function update(event: PointerEvent<HTMLElement>) {
    const action = drag.current;
    if (!action || action.pointerId !== event.pointerId || !bounds) {
      return;
    }
    const next = adjust(
      action.start,
      bounds,
      action.handle,
      event.clientX - action.x,
      event.clientY - action.y,
    );
    if (event.type === 'pointerup') {
      drag.current = null;
      setPreview(undefined);
      onBox(next);
    } else {
      setPreview(next);
    }
  }

  function cancel(event: PointerEvent<HTMLElement>) {
    if (drag.current?.pointerId === event.pointerId) {
      drag.current = null;
      setPreview(undefined);
    }
  }

  function keyboard(event: KeyboardEvent<HTMLElement>, handle: Handle) {
    if (
      !bounds ||
      drag.current ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    const step = event.shiftKey ? 32 : 8;
    const dx =
      event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy =
      event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (dx || dy) {
      event.preventDefault();
      event.stopPropagation();
      onBox(adjust(rect, bounds, handle, dx, dy));
    }
  }

  return (
    <section
      ref={windowRef}
      className={styles.window}
      aria-label={title}
      data-active={active}
      data-dragging={Boolean(preview)}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        zIndex: z,
      }}
      onPointerDownCapture={onFocus}
      onFocusCapture={() => {
        if (!active) {
          onFocus();
        }
      }}
      onPointerMove={update}
      onPointerUp={update}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    >
      <div className={styles.bar}>
        <div
          className={styles.title}
          role="group"
          tabIndex={0}
          data-window-title={kind}
          aria-label={title + ' 창 이동'}
          aria-description="방향키로 이동하고 Shift를 누르면 더 크게 이동합니다."
          onPointerDown={(event) => begin(event, 'move')}
          onKeyDown={(event) => keyboard(event, 'move')}
        >
          <span>{title}</span>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label={title + ' 창 닫기'}
          onClick={(e) => onClose(e.detail === 0)}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M3 3 9 9M9 3 3 9"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <div className={styles.content}>{children}</div>
      {EDGES.map((edge) => (
        <div
          key={edge}
          data-edge={edge}
          className={styles.handle}
          style={{ cursor: edge + '-resize' }}
          onPointerDown={(event) => begin(event, edge)}
          {...(edge === 'se'
            ? {
                role: 'group',
                tabIndex: 0,
                'aria-label': title + ' 창 크기 조절',
                'aria-description':
                  '방향키로 크기를 조절하고 Shift를 누르면 더 크게 조절합니다.',
                onKeyDown: (event: KeyboardEvent<HTMLElement>) =>
                  keyboard(event, edge),
              }
            : { 'aria-hidden': true })}
        />
      ))}
    </section>
  );
}
