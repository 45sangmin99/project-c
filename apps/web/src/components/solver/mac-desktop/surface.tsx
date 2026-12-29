import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { MotionConfig } from 'motion/react';
import type { Wallpaper } from './wallpaper';
import './glass.css';
import './pane.css';

const REDUCE = '(prefers-reduced-motion: reduce)';
function observeMotion(update: () => void) {
  const media = window.matchMedia(REDUCE);
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}

export function useDesktopMotion(): boolean {
  return useSyncExternalStore(
    observeMotion,
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
}

interface SurfaceProps {
  readonly children: ReactNode;
  readonly wallpaper?: Wallpaper;
  readonly reduced: boolean;
  readonly locked?: boolean;
  readonly className: string;
}
export function Surface({
  children,
  wallpaper,
  reduced,
  locked = false,
  className,
}: SurfaceProps) {
  const backdrop:
    | (CSSProperties & {
        '--yl-wallpaper': string;
        '--yl-ratio': number;
      })
    | undefined = wallpaper && {
    '--yl-wallpaper': 'url("' + wallpaper.src + '")',
    '--yl-ratio': wallpaper.ratio,
  };
  const rootRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = rootRef.current;
    if (!viewport || !root) return;
    // 일부 모바일 브라우저는 키보드가 열려도 레이아웃 뷰포트를 줄이지 않는다.
    function resize() {
      if (!viewport || !root) return;
      const keyboard =
        viewport.scale === 1 && viewport.height < window.innerHeight - 80;
      root.style.height = keyboard ? viewport.height + 'px' : '';
      root.style.top = keyboard ? viewport.offsetTop + 'px' : '';
    }
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    };
  }, []);
  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <main
        ref={rootRef}
        style={backdrop}
        className={
          className +
          ' fixed inset-x-0 top-0 isolate h-dvh max-h-full overflow-clip text-ink'
        }
        data-desktop=""
        data-unlocked={!locked}
      >
        <div
          className="absolute inset-0 -z-10 overflow-clip"
          aria-hidden="true"
        >
          <div className="yl-tide size-full" />
        </div>
        {children}
      </main>
    </MotionConfig>
  );
}
