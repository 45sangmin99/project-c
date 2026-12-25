import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Rnd } from 'react-rnd';
import {
  Columns2,
  FileText,
  Maximize2,
  Minus,
  NotebookPen,
  SquareTerminal,
  X,
} from 'lucide-react';
import { FinderMark, FolderArt, SlackMark, Wallpaper } from './desktop-art';
import {
  bringToFront,
  windowBounds,
  type AppId,
  type Bounds,
  type Size,
} from './windows';
import styles from './desktop.module.css';

const APPS = ['files', 'slack', 'assistant', 'document'] as const;
const START: AppId[] = ['assistant', 'slack'];

export function useWindows() {
  const [stack, setStack] = useState<AppId[]>(START);
  const [minimized, setMinimized] = useState<AppId[]>([]);
  const [positions, setPositions] = useState<Partial<Record<AppId, Bounds>>>(
    {},
  );
  const [maximized, setMaximized] = useState<AppId[]>([]);
  function open(app: AppId) {
    setStack((prev) => bringToFront(prev, app));
    setMinimized((prev) =>
      prev.includes(app) ? prev.filter((id) => id !== app) : prev,
    );
  }
  function close(app: AppId, minimize = false) {
    setStack((prev) => prev.filter((id) => id !== app));
    if (minimize) {
      setMinimized((prev) => [...prev, app]);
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
    setStack(START);
    setPositions({});
    setMaximized([]);
    setMinimized([]);
  }
  return {
    stack,
    minimized,
    maximized,
    positions,
    open,
    close,
    maximize,
    place,
    reset,
  };
}

type DesktopProps = {
  windows: ReturnType<typeof useWindows>;
  contents: Record<AppId, ReactNode>;
  fileName: string;
  agent: string;
  answerName: string;
  onAnswer: () => void;
  onFiles: () => void;
};

export function Desktop({
  windows,
  contents,
  fileName,
  agent,
  answerName,
  onAnswer,
  onFiles,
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
    reset,
  } = windows;
  const labels: Record<AppId, string> = {
    files: '파일',
    slack: 'Slack',
    assistant: agent,
    document: fileName,
  };
  const showDocument =
    fileName !== answerName &&
    (stack.includes('document') || minimized.includes('document'));
  const icons = {
    files: <FinderMark />,
    slack: <SlackMark />,
    assistant: <SquareTerminal />,
    document: showDocument ? <FileText /> : <NotebookPen />,
  };
  const compact = area.width <= 720 || area.height < 300;
  useLayoutEffect(() => {
    const element = areaRef.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(() => {
      setArea({ width: element.clientWidth, height: element.clientHeight });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  function renderWindow(app: AppId) {
    const layer = stack.indexOf(app);
    if (
      !area.width ||
      !area.height ||
      layer < 0 ||
      (compact && app !== stack.at(-1))
    ) {
      return null;
    }
    const fixed = compact || maximized.includes(app);
    const rect = fixed
      ? { ...area, x: 0, y: 0 }
      : windowBounds(app, area, positions[app]);
    return (
      <Rnd
        key={app}
        style={{ zIndex: layer + 1 }}
        bounds="parent"
        position={{ x: rect.x, y: rect.y }}
        size={{ width: rect.width, height: rect.height }}
        minWidth={Math.min(288, area.width)}
        minHeight={Math.min(290, area.height)}
        disableDragging={fixed}
        enableResizing={!fixed}
        dragHandleClassName={styles.bar}
        cancel="button"
        onDragStart={() => open(app)}
        onResizeStart={() => open(app)}
        onDragStop={(_, data) => place(app, { ...rect, x: data.x, y: data.y })}
        onResizeStop={(_, direction, element, delta, pos) =>
          place(app, {
            ...pos,
            width: element.offsetWidth,
            height: element.offsetHeight,
          })
        }
      >
        <section
          className={styles.window}
          data-app={app}
          aria-label={labels[app]}
          onPointerDownCapture={() => open(app)}
          onFocusCapture={() => open(app)}
        >
          <div
            className={styles.bar}
            onDoubleClick={(event) => {
              if (!compact && event.target === event.currentTarget) {
                maximize(app);
              }
            }}
          >
            <div className={styles.lights}>
              <button
                title="닫기"
                aria-label={labels[app] + ' 닫기'}
                onClick={() => close(app)}
              >
                <X />
              </button>
              <button
                title="최소화"
                aria-label={labels[app] + ' 최소화'}
                onClick={() => close(app, true)}
              >
                <Minus />
              </button>
              {!compact && (
                <button
                  title="확대 또는 복원"
                  aria-label={labels[app] + ' 확대 또는 복원'}
                  aria-pressed={fixed}
                  onClick={() => maximize(app)}
                >
                  <Maximize2 />
                </button>
              )}
            </div>
            <span>{labels[app]}</span>
          </div>
          {contents[app]}
        </section>
      </Rnd>
    );
  }
  return (
    <div className={styles.desktop}>
      <Wallpaper />
      <div className={styles.area} ref={areaRef}>
        <div className={styles.folders}>
          <button onClick={onFiles}>
            <FolderArt />
            문제 자료
          </button>
          <button onClick={onAnswer}>
            <FolderArt />
            답안 작성
          </button>
        </div>
        {APPS.map(renderWindow)}
      </div>
      <div className={styles.dock} role="group" aria-label="Dock">
        {APPS.map((app) => {
          const isAnswer = app === 'document' && !showDocument;
          const title = isAnswer ? '답안 작성' : labels[app];
          const running = stack.includes(app) || minimized.includes(app);
          return (
            <button
              key={app}
              title={title}
              aria-label={title}
              data-running={running}
              onClick={() => (isAnswer ? onAnswer() : open(app))}
            >
              <span data-app={isAnswer ? 'answer' : app}>{icons[app]}</span>
            </button>
          );
        })}
        {showDocument && (
          <button title="답안 작성" aria-label="답안 작성" onClick={onAnswer}>
            <span data-app="answer">
              <NotebookPen />
            </span>
          </button>
        )}
        <button
          title="처음 배치로 복원"
          aria-label="처음 배치로 복원"
          onClick={reset}
        >
          <Columns2 />
        </button>
      </div>
    </div>
  );
}
