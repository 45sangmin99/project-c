'use client';

import {
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import styles from './studio.module.css';

const MIN_WIDTH = 15;
const MAX_WIDTH = 30;

const PANES = [
  { value: 'brief', label: '의뢰' },
  { value: 'editor', label: '편집기' },
  { value: 'chat', label: '고객 채팅' },
] as const;

type Pane = (typeof PANES)[number]['value'];

interface StudioLayoutProps {
  readonly toolbar: ReactNode;
  readonly brief: ReactNode;
  readonly editor: ReactNode;
  readonly chat: ReactNode;
}

/** 바깥 요소의 높이를 채운다. 좁은 화면에서는 한 칸씩 보여 준다. */
export function StudioLayout({
  toolbar,
  brief,
  editor,
  chat,
}: StudioLayoutProps) {
  const [leftWidth, setLeftWidth] = useState(22);
  const [rightWidth, setRightWidth] = useState(23);
  const [pane, setPane] = useState<Pane>('editor');

  return (
    <div className={styles.studio}>
      {toolbar}
      <div className={styles.paneTabs} role="group" aria-label="작업 영역">
        {PANES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === pane}
            onClick={() => setPane(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className={styles.columns}
        style={{ '--left': `${leftWidth}%`, '--right': `${rightWidth}%` }}
      >
        <div
          className={styles.pane}
          data-current={pane === 'brief' || undefined}
        >
          {brief}
        </div>
        <ResizeHandle
          label="의뢰 너비"
          side="left"
          width={leftWidth}
          onChange={setLeftWidth}
        />
        <div
          className={styles.pane}
          data-current={pane === 'editor' || undefined}
        >
          {editor}
        </div>
        <ResizeHandle
          label="고객 채팅 너비"
          side="right"
          width={rightWidth}
          onChange={setRightWidth}
        />
        <div
          className={styles.pane}
          data-current={pane === 'chat' || undefined}
        >
          {chat}
        </div>
      </div>
    </div>
  );
}

interface ResizeHandleProps {
  readonly label: string;
  readonly side: 'left' | 'right';
  /** 전체 너비에 대한 백분율 */
  readonly width: number;
  readonly onChange: (width: number) => void;
}

function ResizeHandle({ label, side, width, onChange }: ResizeHandleProps) {
  function resize(nextWidth: number): void {
    onChange(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, nextWidth)));
  }

  function resizeByPointer(event: PointerEvent<HTMLDivElement>): void {
    const columns = event.currentTarget.parentElement;
    if (!columns || !event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    const box = columns.getBoundingClientRect();
    const distance =
      side === 'left' ? event.clientX - box.left : box.right - event.clientX;
    resize((distance / box.width) * 100);
  }

  function resizeByKey(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    const isGrowing = (event.key === 'ArrowRight') === (side === 'left');
    resize(width + (isGrowing ? 1 : -1));
  }

  return (
    <div
      className={styles.handle}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      aria-valuenow={Math.round(width)}
      onPointerDown={(event) =>
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      onPointerMove={resizeByPointer}
      onKeyDown={resizeByKey}
    />
  );
}
