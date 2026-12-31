import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Clock3, FileText, PanelLeft, LogOut, LayoutGrid } from 'lucide-react';
import { ProblemPanel, type ProblemBrief } from './practice/problem-panel';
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
    readonly preparing?: boolean;
    readonly personal?: boolean;
    readonly disabled: boolean;
    readonly notice?: string;
  };
  readonly brief?: ProblemBrief;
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
  brief,
  title,
  clock,
  onExit,
  onSubmit,
  onProblem,
  hasError,
  practice,
}: DesktopProps) {
  // 문제 시작 전에는 도구 선택 창만 열고, 풀이 앱은 마운트하지 않는다.
  const preparing = practice?.preparing;
  const locked = (app: AppId) => !!preparing && app !== 'orca';
  const titles = {
    ...APP_NAMES,
    orca: preparing
      ? 'AI 준비'
      : practice?.personal
        ? 'Antigravity'
        : APP_NAMES.orca,
  };
  const visibleApp = (app: AppId) =>
    !practice || (app !== 'codex' && app !== 'claude');
  function artwork(app: AppId, size = 18) {
    return (
      <AppIcon
        app={app === 'orca' && practice?.personal ? 'antigravity' : app}
        size={size}
      />
    );
  }
  const areaRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Size>({ width: 0, height: 0 });
  const compact = useCompact();
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const panelCoversWorkspace = !!brief && panelOpen && compact;
  const reduced = useDesktopMotion();
  const { stack, minimized, maximized, positions, active, hidden, open } =
    windows;
  const tiled = windows.tiled && !compact;
  const enlarged =
    !compact && active && maximized.includes(active) ? active : undefined;
  const slots = tiled && !enlarged ? tileWindows(stack, area) : {};
  const overflowRef = useRef<HTMLDivElement>(null);
  // 실습은 영역의 크기가 정해지고 첫 창이 마운트된 뒤 Dock에서 펼친다.
  const genie = useGenie(
    areaRef,
    reduced,
    stack,
    hidden || (!!practice && !area.width),
  );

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

  function toggleDesktop() {
    if (!hidden) {
      genie.hide();
    }
    windows.showDesktop();
  }

  function closePanel() {
    setPanelOpen(false);
    toggleRef.current?.focus();
  }

  function close(app: AppId, minimize: boolean) {
    genie.close(app);
    windows.close(app, minimize);
  }

  function openFromDock(app: AppId) {
    if (locked(app)) return;
    if (panelCoversWorkspace) {
      setPanelOpen(false);
    }
    overflowRef.current?.hidePopover();
    open(app);
    requestAnimationFrame(() => {
      areaRef.current
        ?.querySelector<HTMLElement>(`[data-window="${app}"]:not([inert])`)
        ?.focus({ preventScroll: true });
    });
  }

  function renderWindow(app: AppId) {
    if (locked(app)) return null;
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
    const width = Math.min(area.width, 600);
    const height = Math.min(area.height, 460);
    const initial = preparing
      ? {
          width,
          height,
          x: (area.width - width) / 2,
          y: (area.height - height) / 2,
        }
      : undefined;
    const placement =
      compact || enlarged === app
        ? { ...area, x: 0, y: 0 }
        : (slots[app] ?? windowBounds(app, area, positions[app] ?? initial));
    return (
      <AppFrame
        key={app}
        area={areaRef}
        app={app}
        title={titles[app]}
        caption={
          app !== 'vsc' && (
            <>
              <span className="yl-art size-icon-xl">{artwork(app, 24)}</span>
              {titles[app]}
            </>
          )
        }
        hasCustomTools={app === 'vsc' || (app === 'orca' && !preparing)}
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
          {brief ? (
            <button
              ref={toggleRef}
              type="button"
              aria-controls={panelId}
              aria-expanded={panelOpen}
              title={title}
              onClick={() => setPanelOpen((current) => !current)}
              onKeyDown={(event) => {
                if (panelOpen && event.key === 'Escape') {
                  closePanel();
                }
              }}
              className="flex min-h-control-sm max-w-full items-center gap-1.5 rounded-panel border border-white/60 bg-surface/60 px-2.5 aria-expanded:bg-blue-bg aria-expanded:text-blue-hover"
            >
              <PanelLeft className="shrink-0" size={16} aria-hidden />
              <span className="truncate">문제 상황</span>
            </button>
          ) : (
            <button
              type="button"
              className="flex min-h-icon-button max-w-full items-center gap-1.5 rounded-panel px-1"
              title={
                preparing ? 'AI 도구 선택 열기' : title + ' · 문제 설명 열기'
              }
              onClick={onProblem}
            >
              <FileText className="shrink-0" size={16} />
              <span className="truncate">{title}</span>
            </button>
          )}
        </h1>
        {!compact && practice?.notice && (
          <span role="status" className="truncate text-cell max-sm:hidden">
            {practice.notice}
          </span>
        )}
        {clock !== null && (
          <time
            className="ml-auto flex shrink-0 items-center gap-1.5 tabular-nums"
            title={preparing ? '준비 시간' : '남은 시간'}
          >
            <Clock3 size={16} /> {preparing && !compact && '준비 시간 '}
            {clock}
          </time>
        )}
        {!preparing && (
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
            제출하기
          </button>
        )}
      </header>
      <div className="relative flex min-h-0 flex-1">
        {brief && (
          <ProblemPanel
            id={panelId}
            problem={brief}
            compact={compact}
            open={panelOpen}
            onClose={closePanel}
            onProblem={() => {
              setPanelOpen(false);
              onProblem();
            }}
          />
        )}
        <div
          ref={areaRef}
          className="mac-area relative isolate min-h-0 min-w-0 flex-1"
          data-layout={compact ? 'compact' : tiled ? 'tiled' : 'free'}
          data-scroll={Object.values(slots).some(
            (box) => box.y + box.height > area.height + 0.5,
          )}
          inert={hidden || panelCoversWorkspace}
        >
          {DOCK.filter(visibleApp).map(renderWindow)}
        </div>
      </div>
      <Dock
        apps={compact ? MAIN_APPS : DOCK.filter(visibleApp)}
        titles={titles}
        locked={locked}
        shortLabels={compact ? { files: '파일' } : undefined}
        unread={!preparing && windows.unread ? 'slack' : undefined}
        artwork={(app) => (
          <>
            {artwork(app)}
            {!preparing && app === 'slack' && windows.unread && (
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
        hidden={hidden || panelCoversWorkspace}
        tiled={tiled}
        onTile={compact ? undefined : windows.toggleTiles}
        onDesktop={() => {
          if (panelCoversWorkspace) {
            setPanelOpen(false);
          } else {
            toggleDesktop();
          }
        }}
        onReview={compact || preparing ? undefined : onSubmit}
        reviewDisabled={practice?.disabled}
        onOpen={openFromDock}
        onMinimize={(app) => close(app, true)}
        extraTool={(props) =>
          compact &&
          !preparing && (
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
      {compact && !preparing && (
        <div
          id="solver-more-apps"
          popover="auto"
          ref={overflowRef}
          className="mac-more p-2 text-ink"
          aria-label="다른 앱"
        >
          {OTHER_APPS.filter(visibleApp).map((app) => (
            <button
              type="button"
              key={app}
              className="label-button flex min-h-control w-full items-center gap-3 rounded-panel px-3 hover:bg-row-hover"
              aria-pressed={app === active}
              onClick={() => {
                if (app === active && !panelCoversWorkspace) {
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
