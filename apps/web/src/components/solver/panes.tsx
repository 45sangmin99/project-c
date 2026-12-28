import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
  type MouseEvent,
} from 'react';
import { Columns2, Rows2, FileText } from 'lucide-react';
import {
  getDropEdge,
  getSplitLimits,
  isReversed,
  isStacked,
  type Edge,
  type Point,
} from './split';
import styles from './studio.module.css';

const DIRECTIONS = {
  left: '왼쪽',
  right: '오른쪽',
  top: '위쪽',
  bottom: '아래쪽',
};
type Drag = Point & { name: string; edge: Edge | null };
type Surface = RefObject<HTMLDivElement | null>;

export function useFileDrag(
  surfaceRef: Surface,
  isMobile: boolean,
  onDrop: (name: string, edge: Edge, session?: number) => void,
) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const startRef = useRef<(Point & { pointerId: number }) | null>(null);
  const suppressClickRef = useRef(false);
  function cancel() {
    startRef.current = null;
    setDrag(null);
  }
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && startRef.current) {
        event.preventDefault();
        suppressClickRef.current = true;
        cancel();
      }
    }
    window.addEventListener('keydown', escape, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);
  function target(point: Point) {
    const surface = surfaceRef.current;
    if (!surface) {
      return null;
    }
    const bounds = surface.getBoundingClientRect();
    const chat = surface.querySelector('[data-prompt-pane]');
    // Dropping near an edge of the prompt pane also works in an existing split.
    if (chat && !isMobile) {
      const edge = getDropEdge(point, chat.getBoundingClientRect(), false);
      if (edge) {
        return edge;
      }
    }
    return getDropEdge(point, bounds, isMobile);
  }
  function fileButton(name: string, onClick: () => void, session?: number) {
    return {
      'data-draggable': true,
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (!event.isPrimary || event.button !== 0) {
          return;
        }
        const { clientX, clientY, pointerId } = event;
        event.currentTarget.setPointerCapture(pointerId);
        startRef.current = { clientX, clientY, pointerId };
        suppressClickRef.current = false;
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const start = startRef.current;
        if (!start || start.pointerId !== event.pointerId) {
          return;
        }
        const { clientX, clientY } = event;
        if (
          !suppressClickRef.current &&
          Math.hypot(clientX - start.clientX, clientY - start.clientY) < 5
        ) {
          return;
        }
        suppressClickRef.current = true;
        const bounds = surfaceRef.current?.getBoundingClientRect();
        if (bounds) {
          setDrag({
            name,
            clientX: clientX - bounds.left,
            clientY: clientY - bounds.top,
            edge: target(event),
          });
        }
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        if (startRef.current?.pointerId !== event.pointerId) {
          return;
        }
        const edge = target(event);
        cancel();
        if (suppressClickRef.current && edge) {
          onDrop(name, edge, session);
        }
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onClick(event: MouseEvent<HTMLButtonElement>) {
        if (!suppressClickRef.current || event.detail === 0) {
          onClick();
        }
        suppressClickRef.current = false;
      },
    };
  }
  return { drag, fileButton };
}

export type FileButton = ReturnType<typeof useFileDrag>['fileButton'];

export function DropPreview({ drag }: { drag: Drag }) {
  const { edge, clientX, clientY, name } = drag;
  return (
    <>
      {edge && (
        <div aria-hidden="true" className={styles.dropZone} data-edge={edge}>
          <span>
            {isStacked(edge) ? <Rows2 size={17} /> : <Columns2 size={17} />}
            {DIRECTIONS[edge]}에 열기
          </span>
        </div>
      )}
      <div
        aria-hidden="true"
        className={styles.dragLabel}
        style={{ left: clientX, top: clientY }}
      >
        <FileText size={15} />
        <span>{name}</span>
      </div>
    </>
  );
}

type DividerProps = {
  surfaceRef: Surface;
  edge: Edge;
  ratio: number;
  onChange: (ratio: number) => void;
};
export function Divider({ surfaceRef, edge, ratio, onChange }: DividerProps) {
  const stacked = isStacked(edge);
  const reversed = isReversed(edge);
  const [length, setLength] = useState(0);
  const { min, max } = getSplitLimits(length);
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) {
      return;
    }
    const observer = new ResizeObserver(([entry]) =>
      setLength(stacked ? entry.contentRect.height : entry.contentRect.width),
    );
    observer.observe(surface);
    return () => observer.disconnect();
  }, [surfaceRef, stacked]);
  function resize(value: number) {
    onChange(Math.max(min, Math.min(max, Math.round(value))));
  }
  useEffect(() => {
    if (length > 0 && (ratio < min || ratio > max)) {
      onChange(Math.max(min, Math.min(max, ratio)));
    }
  }, [length, min, max, ratio, onChange]);
  return (
    <div
      className={styles.divider}
      tabIndex={0}
      role="separator"
      aria-label="분할 크기 조절"
      aria-orientation={stacked ? 'horizontal' : 'vertical'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={reversed ? 100 - ratio : ratio}
      title="드래그로 크기 조절 · 두 번 클릭해 균등 분할"
      onPointerDown={(event) => {
        if (event.button === 0 && event.isPrimary) {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
          return;
        }
        const box = surfaceRef.current?.getBoundingClientRect();
        if (!box) {
          return;
        }
        const progress = stacked
          ? (event.clientY - box.top) / box.height
          : (event.clientX - box.left) / box.width;
        resize((reversed ? 1 - progress : progress) * 100);
      }}
      onDoubleClick={() => onChange(50)}
      onKeyDown={(event) => {
        const keys = stacked
          ? ['ArrowUp', 'ArrowDown']
          : ['ArrowLeft', 'ArrowRight'];
        if (event.key === 'Enter') {
          onChange(50);
        }
        if (keys.includes(event.key)) {
          event.preventDefault();
          resize(
            ratio + (event.key === keys[0] ? -5 : 5) * (reversed ? -1 : 1),
          );
        }
      }}
    />
  );
}
