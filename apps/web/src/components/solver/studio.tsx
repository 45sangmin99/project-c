import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Columns2,
  Files,
  History,
  PanelLeftOpen,
  PanelLeftClose,
  Rows2,
  Search,
  Settings,
  Square,
} from 'lucide-react';
import { Divider, DropPreview, useFileDrag } from './panes';
import { isStacked, oppositeEdge, type Edge } from './split';
import { type Panel } from './files';
import styles from './studio.module.css';

function Person() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <circle cx="12" cy="6.45" r="4.55" />
      <path d="M8 12.25c2.25 2.04 5.75 2.04 8 0 2.16 1.17 3.55 2.99 4.04 5.12l.47 2.06A2.1 2.1 0 0 1 18.46 22H5.54a2.1 2.1 0 0 1-2.05-2.57l.47-2.06C4.45 15.24 5.84 13.42 8 12.25Z" />
    </svg>
  );
}
const TOOLS = [
  { name: '탐색기', icon: Files },
  { name: '검색', icon: Search },
  { name: '세션 기록', icon: History },
  { name: '담당자 대화', icon: Person },
  { name: '설정', icon: Settings },
] as const;
const LAYOUTS = [
  { label: '대화만 보기', edge: null, icon: Square },
  { label: '좌우 분할', edge: 'right', icon: Columns2 },
  { label: '상하 분할', edge: 'bottom', icon: Rows2 },
] as const;

export function useOrcaLayout(
  active: boolean,
  panel: Panel | null,
  setPanel: (panel: Panel | null) => void,
  onLayout: (side: Edge | null) => void,
) {
  const [edge, setEdge] = useState<Edge | null>(null);
  const [ratio, setRatio] = useState(50);
  const [width, setWidth] = useState(800);
  const [theme, setTheme] = useState<'dark' | 'light'>();
  const wrapRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const previousPanelRef = useRef<Panel>('탐색기');
  const small = width < 490;
  const placement = small && edge && !isStacked(edge) ? 'bottom' : edge;
  const overlay = small || (!!placement && width < 720);
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);
  function toggle(next?: Panel) {
    if (panel) previousPanelRef.current = panel;
    setPanel(
      next
        ? panel === next
          ? null
          : next
        : panel
          ? null
          : previousPanelRef.current,
    );
  }
  function changeLayout(side: Edge | null) {
    setRatio(50);
    setEdge(side);
    if (side && width < 720) setPanel(null);
    onLayout(side);
  }
  function toggleTheme() {
    const dark = theme
      ? theme === 'dark'
      : window.matchMedia('(prefers-color-scheme:dark)').matches;
    setTheme(dark ? 'light' : 'dark');
  }
  useEffect(() => {
    if (!active) return;
    function keydown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector('dialog[open]')
      )
        return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (key === 'b') {
          event.preventDefault();
          toggle();
        }
        if (key === 'p' || (event.shiftKey && key === 'f')) {
          event.preventDefault();
          setPanel('검색');
        }
      }
      if (key === 'escape') {
        if (overlay && panel) setPanel(null);
        else if (placement) changeLayout(null);
        else setPanel(null);
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [active, panel, placement, overlay]);
  function flip() {
    if (placement) setEdge(oppositeEdge(placement));
  }
  return {
    wrapRef,
    surfaceRef,
    panel,
    toggle,
    setPanel,
    small,
    placement,
    overlay,
    theme,
    changeLayout,
    ratio,
    setRatio,
    edge,
    setEdge,
    width,
    flip,
    toggleTheme,
  };
}

export function OrcaFrame({
  layout,
  drag,
  sidebar,
  children,
  secondary,
}: {
  readonly layout: ReturnType<typeof useOrcaLayout>;
  readonly drag: ReturnType<typeof useFileDrag>['drag'];
  readonly sidebar: ReactNode;
  readonly children: ReactNode;
  readonly secondary: ReactNode;
}) {
  const {
    wrapRef,
    surfaceRef,
    panel,
    toggle,
    setPanel,
    small,
    placement,
    overlay,
    theme,
    changeLayout,
    ratio,
    setRatio,
  } = layout;
  const surfaceStyle: CSSProperties & { '--split-grow': number } = {
    '--split-grow': ratio / (100 - ratio),
  };
  return (
    <div className={styles.studio} data-dragging={!!drag} data-theme={theme}>
      <div className={styles.layouts} role="group" aria-label="화면 배치">
        {LAYOUTS.map(({ icon: Icon, edge: side, label }) => (
          <button
            key={label}
            title={label}
            aria-label={label}
            hidden={small && side === 'right'}
            aria-pressed={
              side && placement
                ? isStacked(side) === isStacked(placement)
                : side === placement
            }
            onClick={() => changeLayout(side)}
          >
            <Icon size={16} />
          </button>
        ))}
      </div>
      <div className={styles.desk} ref={wrapRef} data-overlay={overlay}>
        <div className={styles.rail} role="group" aria-label="RAON 도구">
          <button
            onClick={() => toggle()}
            aria-controls="solver-sidebar"
            aria-expanded={!!panel}
            aria-label={panel ? '사이드 패널 접기' : '사이드 패널 열기'}
            title="사이드 패널 전환 (⌘/Ctrl B)"
          >
            {panel ? <PanelLeftClose /> : <PanelLeftOpen />}
          </button>
          {TOOLS.map(({ name, icon: Icon }) => (
            <button
              key={name}
              title={name}
              aria-label={name}
              aria-pressed={panel === name}
              onClick={() => toggle(name)}
            >
              <Icon />
            </button>
          ))}
        </div>
        <aside
          id="solver-sidebar"
          hidden={!panel}
          aria-label={panel ?? '사이드 패널'}
          className={styles.side}
        >
          {sidebar}
        </aside>
        {panel && overlay && (
          <button
            className={styles.scrim}
            aria-label="패널 닫기"
            onClick={() => setPanel(null)}
          />
        )}
        <div
          className={styles.surface + ' yl-sheet'}
          ref={surfaceRef}
          data-edge={placement ?? 'focus'}
          style={surfaceStyle}
        >
          {children}
          {placement && (
            <>
              <Divider
                surfaceRef={surfaceRef}
                edge={placement}
                ratio={ratio}
                onChange={setRatio}
              />
              {secondary}
            </>
          )}
          {drag && <DropPreview drag={drag} />}
        </div>
      </div>
    </div>
  );
}
