import { useLayoutEffect, useRef, useState } from 'react';
import { Clock3, FileText, LogOut, LayoutGrid, Orbit } from 'lucide-react';
import { AppIcon } from './desktop-art';
import {
  APP_NAMES,
  DOCK,
  MAIN_APPS,
  OTHER_APPS,
  windowBounds,
  type AppId,
  type Size,
} from './windows';
import { AppFrame, type AppFrameProps } from './mac-desktop/app-frame';
import { Dock } from './mac-desktop/dock';
import { DockItem } from './mac-desktop/dock-item';
import { Surface, useDesktopMotion } from './mac-desktop/surface';
import { tileWindows } from './mac-desktop/tiles';
import { useCompact } from './mac-desktop/use-compact';
import { useGenie } from './mac-desktop/use-genie';
import type { Windows } from './mac-desktop/use-windows';
import './mac-desktop/solver.css';

type DesktopProps = {
  readonly windows: Windows;
  readonly contents: Partial<Record<AppId, AppFrameProps['children']>>;
  readonly practice?: {
    readonly preparing: boolean;
    readonly disabled: boolean;
    readonly notice?: string;
  };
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
  practice,
}: DesktopProps) {
  const apps: readonly AppId[] = practice
    ? practice.preparing
      ? ['orca']
      : ['slack', 'files', 'vsc', 'orca', 'browser']
    : DOCK;
  const titles = practice
    ? {
        ...APP_NAMES,
        orca: 'Antigravity',
        slack: '담당자',
        vsc: '편집기와 터미널',
        browser: '저장한 HTML',
      }
    : APP_NAMES;
  function artwork(app: AppId, size = 18) {
    return practice && app === 'orca' ? (
      <span className="grid size-full place-items-center rounded-panel bg-ink text-on-fill">
        <Orbit className="size-3/4" aria-hidden="true" />
      </span>
    ) : (
      <AppIcon app={app} size={size} />
    );
  }
  const areaRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Size>({ width: 0, height: 0 });
  const compact = useCompact();
  const reduced = useDesktopMotion();
  const { stack, minimized, maximized, positions, active, hidden, open } =
    windows;
  const tiled = windows.tiled && !compact;
  const enlarged =
    !compact && active && maximized.includes(active) ? active : undefined;
  const slots = tiled && !enlarged ? tileWindows(stack, area) : {};
  const overflowRef = useRef<HTMLDivElement>(null);
  const genie = useGenie(areaRef, reduced, stack, hidden);

  useLayoutEffect(() => {
    const element = areaRef.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(() =>
      setArea({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = areaRef.current;
    if (!element) {
      return;
    }
    if (!tiled || enlarged) {
      element.scrollTop = 0;
      return;
    }
    const box = active && slots[active];
    if (
      box &&
      (box.y < element.scrollTop ||
        box.y + box.height > element.scrollTop + element.clientHeight)
    ) {
      element.scrollTop = box.y;
    }
  }, [tiled, enlarged, active, area, stack]);

  function close(app: AppId, minimize: boolean) {
    genie.close(app);
    windows.close(app, minimize);
  }

  function openFromDock(app: AppId) {
    overflowRef.current?.hidePopover();
    open(app);
    requestAnimationFrame(() => {
      areaRef.current
        ?.querySelector<HTMLElement>(`[data-window="${app}"]:not([inert])`)
        ?.focus({ preventScroll: true });
    });
  }

  function renderWindow(app: AppId) {
    const layer = stack.indexOf(app);
    if (
      !area.width ||
      !area.height ||
      (layer < 0 && !minimized.includes(app))
    ) {
      return null;
    }
    const content = contents[app];
    const visible =
      !hidden && layer >= 0 && (!(compact || enlarged) || app === active);
    const placement =
      compact || enlarged === app
        ? { ...area, x: 0, y: 0 }
        : (slots[app] ?? windowBounds(app, area, positions[app]));
    return (
      <AppFrame
        key={app}
        area={areaRef}
        app={app}
        title={titles[app]}
        caption={
          (practice || app !== 'vsc') && (
            <>
              <span className="yl-art size-icon-xl">{artwork(app, 24)}</span>
              {titles[app]}
            </>
          )
        }
        hasCustomTools={!practice && (app === 'orca' || app === 'vsc')}
        compact={compact}
        tile={tiled ? 'grid' : undefined}
        sidebarInTiles
        placement={placement}
        layer={visible ? layer : -1}
        active={active === app}
        enlarged={enlarged === app}
        reduced={reduced}
        onPlace={(bounds) => windows.place(app, bounds)}
        onClose={(minimize) => close(app, minimize)}
        onFocus={() => {
          if (active !== app) {
            open(app);
          }
        }}
        onZoom={() => {
          open(app);
          windows.maximize(app);
        }}
      >
        {typeof content === 'function' ? (
          content
        ) : (
          <div
            className="mac-content flex min-h-0 flex-1 flex-col overflow-hidden"
            data-app={app}
          >
            {content}
          </div>
        )}
      </AppFrame>
    );
  }
  return (
    <Surface className="mac-desktop flex flex-col" reduced={reduced}>
      <header className="mac-menu label-button flex shrink-0 items-center gap-2 px-2 md:gap-4 md:px-5">
        {onExit && (
          <button
            type="button"
            className="grid size-icon-button shrink-0 place-items-center rounded-panel"
            aria-label={practice ? '나가기' : '저장 후 나가기'}
            title={practice ? '나가기' : '저장 후 나가기'}
            onClick={onExit}
          >
            <LogOut size={18} />
          </button>
        )}
        <h1 className="min-w-0">
          <button
            type="button"
            className="flex min-h-icon-button max-w-full items-center gap-1.5 rounded-panel px-1"
            title={
              practice?.preparing
                ? 'Antigravity 열기'
                : title + ' · 문제 설명 열기'
            }
            onClick={onProblem}
          >
            <FileText className="shrink-0" size={16} />
            <span className="truncate">{title}</span>
          </button>
        </h1>
        {practice?.notice && (
          <span role="status" className="truncate text-cell max-sm:hidden">
            {practice.notice}
          </span>
        )}
        {clock !== null && (
          <time
            className="ml-auto flex shrink-0 items-center gap-1.5 tabular-nums"
            title="남은 시간"
          >
            <Clock3 size={16} /> {clock}
          </time>
        )}
        <button
          type="button"
          className={
            (clock === null ? 'ml-auto ' : '') +
            'min-h-control-sm shrink-0 rounded-panel bg-blue-hover px-3 text-on-fill'
          }
          aria-haspopup="dialog"
          disabled={practice?.disabled}
          onClick={onSubmit}
        >
          {practice?.preparing ? '문제 시작' : '제출하기'}
        </button>
      </header>
      <div
        ref={areaRef}
        className="mac-area relative isolate min-h-0 flex-1"
        data-layout={compact ? 'compact' : tiled ? 'tiled' : 'free'}
        data-scroll={Object.values(slots).some(
          (box) => box.y + box.height > area.height + 0.5,
        )}
        inert={hidden}
      >
        {apps.map(renderWindow)}
      </div>
      <Dock
        apps={practice ? apps : compact ? MAIN_APPS : DOCK}
        titles={titles}
        shortLabels={compact ? { files: '파일' } : undefined}
        unread={windows.unread ? 'slack' : undefined}
        artwork={(app) => (
          <>
            {artwork(app)}
            {app === 'slack' && windows.unread && (
              <span
                className="mac-badge absolute grid size-4.5 place-items-center rounded-round bg-red-hover text-on-fill"
                aria-hidden="true"
              >
                1
              </span>
            )}
          </>
        )}
        stack={stack}
        minimized={minimized}
        reduced={reduced}
        hidden={hidden}
        tiled={tiled}
        onTile={compact ? undefined : windows.toggleTiles}
        onDesktop={() => {
          if (!hidden) {
            genie.hide();
          }
          windows.showDesktop();
        }}
        onReview={compact || practice ? undefined : onSubmit}
        onOpen={openFromDock}
        onMinimize={(app) => close(app, true)}
        extraTool={(props) =>
          !practice &&
          compact && (
            <DockItem
              {...props}
              label="다른 앱"
              shortLabel="앱"
              popoverTarget="solver-more-apps"
            >
              <span className="yl-tile-icon grid size-full place-items-center text-on-fill">
                <LayoutGrid className="size-3/5" aria-hidden="true" />
              </span>
            </DockItem>
          )
        }
      />
      {!practice && compact && (
        <div
          id="solver-more-apps"
          popover="auto"
          ref={overflowRef}
          className="mac-more p-2 text-ink"
          aria-label="다른 앱"
        >
          {OTHER_APPS.map((app) => (
            <button
              type="button"
              key={app}
              className="label-button flex min-h-control w-full items-center gap-3 rounded-panel px-3 hover:bg-row-hover"
              aria-pressed={app === active}
              onClick={() => {
                if (app === active) {
                  overflowRef.current?.hidePopover();
                  close(app, true);
                } else {
                  openFromDock(app);
                }
              }}
            >
              <AppIcon app={app} size={24} />
              {APP_NAMES[app]}
              {(stack.includes(app) || minimized.includes(app)) && (
                <span
                  className="ml-auto size-1.5 rounded-round bg-blue"
                  aria-label="실행 중"
                />
              )}
            </button>
          ))}
        </div>
      )}
      {hasError && (
        <div
          className="text-caption absolute inset-x-3 top-14 z-30 mx-auto w-fit rounded-panel bg-ink px-3 py-2 text-on-fill shadow-toast"
          role="alert"
        >
          저장하지 못한 변경 사항이 있어요. 연결과 저장 공간을 확인하세요.
        </div>
      )}
    </Surface>
  );
}
