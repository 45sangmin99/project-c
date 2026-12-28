import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { AppId } from '../windows';
import { foldWindow } from './genie';

export function useGenie(
  area: RefObject<HTMLDivElement | null>,
  reduced: boolean,
  stack: readonly string[],
  hidden: boolean,
): { close: (app: AppId) => void; hide: () => void } {
  const running = useRef(new Map<string, ReturnType<typeof foldWindow>>());
  const previous = useRef<readonly string[]>([]);

  function play(app: string, opening: boolean, windowCount = 1) {
    const active = running.current.get(app);
    const frame = area.current?.querySelector<HTMLElement>(
      `[data-window="${app}"]`,
    );
    const root = area.current?.closest('[data-desktop]');
    const origin =
      root?.querySelector<HTMLElement>(`[data-dock="${app}"] .yl-art`) ??
      root?.querySelector<HTMLElement>('.yl-dock [popovertarget] .yl-art');
    if (
      reduced ||
      !frame ||
      !origin ||
      !frame.offsetHeight ||
      getComputedStyle(frame).visibility === 'hidden'
    ) {
      active?.stop();
      return;
    }
    if (active?.frame === frame) {
      active.redirect(opening);
      return;
    }
    active?.stop();
    running.current.set(
      app,
      foldWindow({
        frame,
        origin,
        opening,
        windowCount,
        onFinish: () => running.current.delete(app),
      }),
    );
  }

  useLayoutEffect(() => {
    const motions = running.current;
    function stop() {
      for (const fold of motions.values()) {
        fold.stop();
      }
    }
    window.addEventListener('resize', stop);
    return () => {
      window.removeEventListener('resize', stop);
      stop();
    };
  }, [reduced]);

  useLayoutEffect(() => {
    const visible = hidden ? [] : stack;
    const last = previous.current.at(-1);
    if (last && last !== visible.at(-1) && visible.includes(last)) {
      // 방금 열던 창을 뒤로 보냈다면 애니메이션이 새 창을 가리지 않게 한다.
      running.current.get(last)?.stop();
    }
    const opened = visible.filter((app) => !previous.current.includes(app));
    for (const app of opened) {
      play(app, true, opened.length);
    }
    previous.current = visible;
  }, [stack, hidden]);

  return {
    close(app: AppId) {
      play(app, false);
    },
    hide() {
      for (const app of stack) {
        play(app, false, stack.length);
      }
    },
  };
}
