import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { Minimize2, Maximize2, Minus, X } from 'lucide-react';
import { APPS } from './icons';
import type { AppId } from './icons';
import { DEFAULTS, INITIAL, loadLayout, saveLayout } from './preferences';
import type { Preferences, WindowState, WindowView } from './preferences';
import styles from './desktop.module.css';

type Size = { width: number; height: number };
type Box = Size & { left: number; top: number };
const GAP = 12;

function isConversation(id: AppId) {
  return id === 'chat' || id === 'agent' || id === 'claude';
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(min, value), max);
}

function getBox(window: WindowState, bounds: Size): Box {
  const { width: w, height: h } = bounds;
  const { position, id } = window;
  const width = clamp(w * 0.46, 480, 672);
  const chatWidth = clamp(w * 0.28, 312, 405);
  const gap = clamp(w * 0.024, 20, 38);
  const left = Math.max(14, Math.round((w - width - chatWidth - gap) / 2 - 36));
  const height = Math.round(Math.min(630, h - 36, Math.max(570, h * 0.83)));
  const top = Math.round((h - height) / 2);
  if (position === 'full') {
    return { left: 0, top: 0, width: w, height: h };
  }
  if (position === 'left' || position === 'right') {
    const sideWidth = Math.floor((w - 3 * GAP) / 2);
    return {
      left: position === 'left' ? GAP : sideWidth + GAP * 2,
      top: GAP,
      width: sideWidth,
      height: h - 2 * GAP,
    };
  }
  let box = position;
  if (!box) {
    if (id === 'brief') {
      box = { left, top, width, height };
    } else if (isConversation(id)) {
      box = {
        left: left + width + gap,
        top: top + 24,
        width: chatWidth,
        height: height - 48,
      };
    } else if (id === 'settings') {
      const size = {
        width: Math.min(486, w - 24),
        height: Math.min(636, h - 24),
      };
      box = { ...size, left: (w - size.width) / 2, top: (h - size.height) / 2 };
    } else {
      const isWide = ['browser', 'sheet', 'code'].includes(id);
      // Leave the conversation unobstructed when opening data or running the app.
      const appWidth = isWide
        ? Math.min(920, left + width - GAP)
        : Math.min(580, w * 0.5);
      box = {
        left: isWide ? left + width - appWidth : left + 46,
        top: Math.max(10, top + (isWide ? -18 : 38)),
        width: appWidth,
        height: isWide ? height + 30 : height - 60,
      };
    }
  }
  const fittedWidth = clamp(box.width, 316, w);
  const fittedHeight = clamp(box.height, 245, h);
  return {
    left: clamp(box.left, 0, w - fittedWidth),
    top: clamp(box.top, 0, h - fittedHeight),
    width: fittedWidth,
    height: fittedHeight,
  };
}

function bringForward(stack: WindowState[], id: AppId, view?: WindowView) {
  const current = stack.find((win) => win.id === id);
  if (!view && current && !current.isHidden && stack.at(-1) === current) {
    return stack;
  }
  return [
    ...stack.filter((win) => win.id !== id),
    { ...current, ...view, id, isHidden: false },
  ];
}

export function useDesktop() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState<Size>({ width: 1280, height: 684 });
  const [stack, setStack] = useState(INITIAL);
  const [preferences, setPreferences] = useState(DEFAULTS);
  const [isReady, setIsReady] = useState(false);
  const [canSaveLayout, setCanSaveLayout] = useState(true);
  const active = stack.filter((win) => !win.isHidden).at(-1)?.id;
  useLayoutEffect(() => {
    try {
      const saved = loadLayout();
      setPreferences(saved.preferences);
      setStack(saved.stack);
    } catch {
      setCanSaveLayout(false);
    }
    setIsReady(true);
  }, []);
  useEffect(() => {
    if (!isReady || !canSaveLayout) {
      return;
    }
    try {
      saveLayout(preferences, stack);
    } catch {
      setCanSaveLayout(false);
    }
  }, [isReady, canSaveLayout, preferences, stack]);

  function configure(changes: Partial<Preferences>) {
    setPreferences((current) => ({ ...current, ...changes }));
  }
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    const measure = () =>
      setBounds({ width: stage.clientWidth, height: stage.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  function open(id: AppId, view?: WindowView) {
    setStack((current) => bringForward(current, id, view));
  }
  function patch(id: AppId, changes: Partial<WindowState>) {
    setStack((current) =>
      current.map((win) => (win.id === id ? { ...win, ...changes } : win)),
    );
  }
  function close(id: AppId) {
    setStack((current) => current.filter((win) => win.id !== id));
  }
  function arrange() {
    setStack((current) => {
      const visible = current.filter((win) => !win.isHidden).slice(-2);
      if (!visible.length) {
        return INITIAL;
      }
      return current.map((win) => {
        if (!visible.includes(win)) {
          return { ...win, isHidden: true };
        }
        if (visible.length === 1) {
          return {
            ...win,
            position: 'full',
            restore: win.position === 'full' ? win.restore : win.position,
          };
        }
        const first = visible[0];
        const shouldReverse = isConversation(first.id);
        return {
          ...win,
          position: (win === first) !== shouldReverse ? 'left' : 'right',
        };
      });
    });
  }

  function reset() {
    setStack((current) => [
      ...current
        .filter((win) => win.id !== 'brief' && win.id !== 'chat')
        .map((win) => ({ id: win.id, isHidden: true })),
      ...INITIAL,
    ]);
  }
  return {
    stageRef,
    bounds,
    preferences,
    configure,
    canSaveLayout,
    stack,
    active,
    open,
    patch,
    close,
    arrange,
    reset,
  };
}

type AppWindowProps = {
  desktop: ReturnType<typeof useDesktop>;
  win: WindowState;
  children: ReactNode;
};
export function AppWindow({ desktop, win, children }: AppWindowProps) {
  const { bounds, active, open, close, patch } = desktop;
  const { id, position } = win;
  const box = getBox(win, bounds);
  const isFull = position === 'full';
  const [snap, setSnap] = useState<'left' | 'right'>();
  function maximize() {
    patch(
      id,
      isFull
        ? { position: win.restore, restore: undefined }
        : { position: 'full', restore: position },
    );
  }
  function startDrag(event: PointerEvent<HTMLElement>, isResize: boolean) {
    if (
      event.button !== 0 ||
      isFull ||
      bounds.width <= 940 ||
      (event.target instanceof Element && event.target.closest('button'))
    ) {
      return;
    }
    const handle = event.currentTarget;
    const { clientX, clientY } = event;
    handle.setPointerCapture(event.pointerId);
    function move(pointer: globalThis.PointerEvent) {
      const x = pointer.clientX - clientX;
      const y = pointer.clientY - clientY;
      if (isResize) {
        patch(id, {
          position: {
            ...box,
            width: clamp(box.width + x, 316, bounds.width - box.left),
            height: clamp(box.height + y, 245, bounds.height - box.top),
          },
        });
      } else {
        setSnap(
          pointer.clientX <= 10
            ? 'left'
            : pointer.clientX >= bounds.width - 10
              ? 'right'
              : undefined,
        );
        patch(id, {
          position: { ...box, left: box.left + x, top: box.top + y },
        });
      }
    }
    handle.onpointermove = move;
    handle.onlostpointercapture = (pointer) => {
      handle.onpointermove = null;
      handle.onlostpointercapture = null;
      if (
        !isResize &&
        (pointer.clientX <= 10 || pointer.clientX >= bounds.width - 10)
      ) {
        patch(id, { position: pointer.clientX <= 10 ? 'left' : 'right' });
      }
      setSnap(undefined);
    };
  }
  return (
    <>
      {snap && (
        <div
          className={styles.snap}
          style={getBox({ id, position: snap }, bounds)}
        />
      )}
      <section
        className={styles.window}
        data-active={active === id}
        data-app={id}
        style={{ ...box, zIndex: desktop.stack.indexOf(win) + 1 }}
        aria-label={APPS[id]}
        hidden={win.isHidden}
        onPointerDownCapture={() => open(id)}
        onFocusCapture={() => open(id)}
      >
        <div
          className={styles.titlebar}
          onPointerDown={(event) => startDrag(event, false)}
          onDoubleClick={(event) => {
            if (
              event.target instanceof Element &&
              !event.target.closest('button')
            ) {
              maximize();
            }
          }}
        >
          <div className={styles.lights}>
            <button
              aria-label={APPS[id] + ' 닫기'}
              title="닫기"
              onClick={() => close(id)}
            >
              <X />
            </button>
            <button
              aria-label={APPS[id] + ' 최소화'}
              title="최소화"
              onClick={() => patch(id, { isHidden: true })}
            >
              <Minus />
            </button>
            <button
              aria-label={APPS[id] + (isFull ? ' 이전 크기' : ' 최대화')}
              title={isFull ? '이전 크기' : '최대화'}
              onClick={maximize}
            >
              {isFull ? <Minimize2 /> : <Maximize2 />}
            </button>
          </div>{' '}
          <b>{APPS[id]}</b>
        </div>
        <div className={styles.content}>{children}</div>
        {!isFull && (
          <div
            className={styles.grip}
            onPointerDown={(event) => startDrag(event, true)}
          />
        )}
      </section>
    </>
  );
}
