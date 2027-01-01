'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './assessment-resizer.module.css';

type Props = {
  axis: 'width' | 'height';
  label: string;
  min: number;
  maxViewport: number;
};

// 오른쪽 패널은 왼쪽으로, 자료 칸은 아래로 끌면 늘어난다.
export function AssessmentResizer({ axis, label, min, maxViewport }: Props) {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; start: number; size: number } | null>(
    null,
  );
  const horizontal = axis === 'width';
  const [value, setValue] = useState(min);
  const [limit, setLimit] = useState(min);
  useEffect(() => {
    const panel = handle.current?.parentElement;
    if (!panel) return;
    function measure() {
      const size = panel?.getBoundingClientRect()[axis];
      const max = horizontal
        ? window.innerWidth * (window.innerWidth <= 960 ? 0.94 : maxViewport)
        : window.innerHeight * maxViewport;
      setLimit(Math.max(min, Math.floor(max)));
      if (size) setValue(Math.round(size));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [axis, horizontal, min, maxViewport]);
  function resize(px?: number) {
    const panel = handle.current?.parentElement;
    if (panel)
      panel.style[axis] =
        px === undefined
          ? ''
          : Math.round(Math.max(min, Math.min(limit, px))) + 'px';
  }
  const increase = horizontal ? 'ArrowLeft' : 'ArrowDown';
  const decrease = horizontal ? 'ArrowRight' : 'ArrowUp';
  return (
    <div
      ref={handle}
      className={styles.handle}
      data-axis={axis}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={horizontal ? 'vertical' : 'horizontal'}
      aria-valuemin={min}
      aria-valuemax={limit}
      aria-valuenow={Math.min(limit, Math.max(min, value))}
      aria-valuetext={value + '픽셀'}
      title={label + ' · 두 번 누르면 원래 크기'}
      onDoubleClick={() => resize()}
      onPointerDown={(event) => {
        const el = event.currentTarget;
        if (event.button !== 0 || !event.isPrimary || !el.parentElement) return;
        el.setPointerCapture(event.pointerId);
        drag.current = {
          pointer: event.pointerId,
          start: horizontal ? event.clientX : event.clientY,
          size: el.parentElement.getBoundingClientRect()[axis],
        };
      }}
      onPointerMove={(event) => {
        const from = drag.current;
        if (!from || from.pointer !== event.pointerId) return;
        resize(
          from.size +
            (horizontal
              ? from.start - event.clientX
              : event.clientY - from.start),
        );
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === increase) resize(value + 24);
        else if (event.key === decrease) resize(value - 24);
        else if (event.key === 'Home') resize(min);
        else if (event.key === 'End') resize(limit);
        else if (event.key === 'Enter') resize();
        else return;
        event.preventDefault();
      }}
    />
  );
}
