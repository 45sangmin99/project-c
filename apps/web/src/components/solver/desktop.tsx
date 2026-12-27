import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Rnd } from 'react-rnd';
import {
  Clock3,
  FileText,
  LogOut,
  Maximize2,
  Minus,
  Monitor,
  X,
} from 'lucide-react';
import { AppIcon } from './desktop-art';
import {
  APP_NAMES,
  DOCK,
  MIN_HEIGHT,
  MIN_WIDTH,
  bringToFront,
  windowBounds,
  type AppId,
  type Bounds,
  type Size,
} from './windows';
import styles from './desktop.module.css';

export function useWindows(initial?: AppId) {
  const [stack, setStack] = useState<AppId[]>(initial ? [initial] : []);
  const [minimized, setMinimized] = useState<AppId[]>([]);
  const [positions, setPositions] = useState<Partial<Record<AppId, Bounds>>>(
    {},
  );
  const [maximized, setMaximized] = useState<AppId[]>([]);
  const [hidden, setHidden] = useState(false);
  const [unread, setUnread] = useState(true);
  const active = hidden ? undefined : stack.at(-1);
  function open(app: AppId) {
    if (app === 'slack') setUnread(false);
    if (hidden) {
      setMinimized((prev) => [...prev, ...stack].filter((id) => id !== app));
      setStack([app]);
      setHidden(false);
      return;
    }
    setStack((prev) => bringToFront(prev, app));
    setMinimized((prev) =>
      prev.includes(app) ? prev.filter((id) => id !== app) : prev,
    );
  }
  function close(app: AppId, minimize = false) {
    setStack((prev) => prev.filter((id) => id !== app));
    if (minimize) {
      setMinimized((prev) => bringToFront(prev, app));
    } else {
      setMaximized((prev) => prev.filter((id) => id !== app));
      setPositions((prev) => ({ ...prev, [app]: undefined }));
    }
  }
  function maximize(app: AppId) {
    setMaximized((prev) =>
      prev.includes(app) ? prev.filter((id) => id !== app) : [...prev, app],
    );
  }
  function place(app: AppId, box: Bounds) {
    setPositions((prev) => ({ ...prev, [app]: box }));
  }
  function reset() {
    setPositions({});
    setMaximized([]);
  }
  return {
    stack,
    minimized,
    maximized,
    positions,
    hidden,
    active,
    unread,
    open,
    close,
    maximize,
    place,
    reset,
    showDesktop: () => setHidden((current) => !current && stack.length > 0),
  };
}

type DesktopProps = {
  readonly windows: ReturnType<typeof useWindows>;
  readonly contents: Record<AppId, ReactNode>;
  readonly title: string;
  readonly clock: string | null;
  readonly onExit?: () => void;
  readonly onSubmit: () => void;
  readonly onProblem: () => void;
  readonly hasError: boolean;
};
export function Desktop({
  windows,
  contents,
  title,
  clock,
  onExit,
  onSubmit,
  onProblem,
  hasError,
}: DesktopProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Size>({ width: 0, height: 0 });
  const {
    stack,
    minimized,
    maximized,
    positions,
    open,
    close,
    maximize,
    place,
    active,
    hidden,
  } = windows;
  const compact = area.width < 520 || area.height < MIN_HEIGHT;
  useLayoutEffect(() => {
    const element = areaRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setArea({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  function renderWindow(app: AppId) {
    const layer = stack.indexOf(app);
    if (!area.width || !area.height || (layer < 0 && !minimized.includes(app)))
      return null;
    const fixed = compact || maximized.includes(app);
    const rect = fixed
      ? { ...area, x: 0, y: 0 }
      : windowBounds(app, area, positions[app]);
    const visible = !hidden && layer >= 0 && (!compact || app === active);
    const label = APP_NAMES[app];
    return (
      <Rnd
        key={app}
        bounds="parent"
        style={{
          zIndex: layer + 1,
          visibility: visible ? 'visible' : 'hidden',
          pointerEvents: visible ? 'auto' : 'none',
        }}
        position={{ x: rect.x, y: rect.y }}
        size={{ width: rect.width, height: rect.height }}
        minWidth={Math.min(MIN_WIDTH, area.width)}
        minHeight={Math.min(MIN_HEIGHT, area.height)}
        disableDragging={fixed}
        enableResizing={!fixed}
        dragHandleClassName={styles.bar}
        cancel="button,input,textarea"
        onDragStart={() => open(app)}
        onResizeStart={() => open(app)}
        onDragStop={(_, point) =>
          place(app, { ...rect, x: point.x, y: point.y })
        }
        onResizeStop={(_, direction, element, delta, pos) =>
          place(app, {
            ...pos,
            width: element.offsetWidth,
            height: element.offsetHeight,
          })
        }
      >
        <section
          aria-label={label}
          inert={!visible}
          className={styles.window}
          data-app={app}
          data-fixed={fixed}
          data-active={active === app}
          onPointerDownCapture={() => open(app)}
          onFocusCapture={() => open(app)}
        >
          <div
            className={styles.bar}
            onDoubleClick={(event) => {
              if (!compact && event.target === event.currentTarget)
                maximize(app);
            }}
          >
            <div className={styles.lights}>
              <button
                title="닫기"
                aria-label={label + ' 닫기'}
                onClick={() => close(app)}
              >
                <X />
              </button>
              <button
                title="최소화"
                aria-label={label + ' 최소화'}
                onClick={() => close(app, true)}
              >
                <Minus />
              </button>
              {!compact && (
                <button
                  title="확대 또는 복원"
                  aria-label={label + ' 확대 또는 복원'}
                  aria-pressed={fixed}
                  onClick={() => maximize(app)}
                >
                  <Maximize2 />
                </button>
              )}
            </div>
            {app !== 'kakao' && app !== 'vsc' && app !== 'files' && (
              <span>
                <AppIcon app={app} size={17} />
                {label}
              </span>
            )}
          </div>
          {contents[app]}
        </section>
      </Rnd>
    );
  }
  return (
    <div className={styles.desktop}>
      <header className={styles.system}>
        {onExit && (
          <button
            aria-label="저장 후 나가기"
            title="저장 후 나가기"
            onClick={onExit}
          >
            <LogOut size={16} />
          </button>
        )}
        <button title={title + ' · 문제 설명 열기'} onClick={onProblem}>
          <FileText size={15} />
          <span>{title}</span>
        </button>
        {clock !== null && (
          <time title="남은 시간">
            <Clock3 size={14} />
            {clock}
          </time>
        )}
        <button onClick={onSubmit} className={styles.submit}>
          제출하기
        </button>
        <button
          aria-label={hidden ? '창 복원' : '바탕화면 보기'}
          title={hidden ? '창 복원' : '바탕화면 보기'}
          onClick={windows.showDesktop}
        >
          <Monitor size={17} />
        </button>
      </header>
      <div className={styles.area} ref={areaRef}>
        <div className={styles.folders}>
          <button onClick={() => open('files')}>
            <AppIcon app="files" size={70} />
            프로젝트
          </button>
          <button onClick={onSubmit}>
            <AppIcon app="submit" size={60} />
            제출하기
          </button>
        </div>
        {[...DOCK, 'files' as const].map(renderWindow)}
      </div>
      <div className={styles.dock} role="group" aria-label="Dock">
        {DOCK.map((app) => (
          <button
            key={app}
            aria-label={APP_NAMES[app]}
            aria-pressed={active === app}
            data-app={app}
            data-running={stack.includes(app) || minimized.includes(app)}
            onClick={() => (active === app ? close(app, true) : open(app))}
          >
            <AppIcon app={app} size={54} />
            {app === 'slack' && windows.unread && (
              <b aria-label="읽지 않은 메시지 1개">1</b>
            )}
          </button>
        ))}
      </div>
      {hasError && (
        <div className={styles.error} role="alert">
          저장하지 못한 변경 사항이 있어요. 연결과 저장 공간을 확인하세요.
        </div>
      )}
    </div>
  );
}
