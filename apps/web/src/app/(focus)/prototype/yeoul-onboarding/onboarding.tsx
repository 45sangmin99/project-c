'use client';

import { useEffect, useRef, useState } from 'react';
import type { Wallpaper } from '../yeoul/wallpaper';
import { Experience } from '../yeoul/experience';

const TIMEOUT = 2000;

export function Onboarding({ wallpaper }: { readonly wallpaper: Wallpaper }) {
  const [entering, setEntering] = useState(true);
  const screenRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const screen = screenRef.current;
    if (!entering) {
      // 입장 중에는 inert 상태라 최초 자동 포커스가 적용되지 않는다.
      screen
        ?.querySelector<HTMLInputElement>('.yl-entry input')
        ?.focus({ preventScroll: true });
      return;
    }
    if (!canvas || !screen) {
      return;
    }
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const tide = screen.querySelector<HTMLDivElement>('.yl-tide');
    if (!tide || motion.matches) {
      setEntering(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const deadline = performance.now() + TIMEOUT;
    const timer = window.setTimeout(finish, TIMEOUT);
    function finish() {
      if (!signal.aborted) {
        setEntering(false);
        controller.abort();
      }
    }
    function skip(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish();
      }
    }
    signal.addEventListener('abort', () => window.clearTimeout(timer));
    motion.addEventListener('change', finish, { signal });
    canvas.addEventListener('webglcontextlost', finish, { signal });
    window.addEventListener('keydown', skip, { signal, capture: true });

    import('./play')
      .then(async ({ play }) => {
        if (signal.aborted) {
          return;
        }
        await play({
          wallpaperUrl: wallpaper.src,
          canvas,
          tide,
          screen,
          signal,
          finish,
          ready() {
            if (performance.now() > deadline) {
              finish();
              return;
            }
            window.clearTimeout(timer);
            canvas.style.background = 'none';
          },
        });
      })
      .catch(finish);
    return () => controller.abort();
  }, [entering, wallpaper.src]);
  return (
    <>
      <div
        ref={screenRef}
        className="yl-projection fixed inset-x-0 top-0 isolate h-dvh"
        inert={entering}
      >
        <Experience wallpaper={wallpaper} />
      </div>
      {entering && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="yl-entrance pointer-events-none fixed inset-x-0 top-0 h-dvh w-full"
        />
      )}
    </>
  );
}
