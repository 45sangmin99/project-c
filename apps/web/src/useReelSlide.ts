import { useLayoutEffect, useRef, type PointerEvent } from "react";

type Drag = { id: number; origin: number; shift: number; started: number };
const transform = (dy: number) => "translate3d(0, " + dy + "px, 0)";

// Only the active video decodes. Adjacent posters sit one viewport above and below it.
export function useReelSlide(
  index: number,
  ready: boolean,
  expanded: boolean,
  advance: (direction: number) => void,
) {
  const trigger = useRef<HTMLButtonElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const drag = useRef<Drag | null>(null);
  const skipClick = useRef(false);
  const wheel = useRef({ sum: 0, last: 0, blocked: false });

  useLayoutEffect(() => {
    const button = trigger.current;
    if (!ready || !button) return;
    // Prevent browser kinetic scrolling from consuming the tap after a swipe.
    function preventFling(e: TouchEvent) {
      const p = drag.current;
      if (
        p &&
        e.touches.length === 1 &&
        Math.abs(p.origin - e.touches[0].clientY) > 6 &&
        e.cancelable
      )
        e.preventDefault();
    }
    button.addEventListener("touchmove", preventFling, { passive: false });
    return () => {
      button.removeEventListener("touchmove", preventFling);
      animation.current?.cancel();
      animation.current = null;
      drag.current = null;
      skipClick.current = false;
    };
  }, [ready, expanded]);

  // Keep the end frame in place until React has put the next clip in the middle.
  useLayoutEffect(() => {
    animation.current?.cancel();
    animation.current = null;
    if (track.current) track.current.style.transform = "";
  }, [index]);

  function settle(step: number, shift = 0) {
    const el = track.current;
    if (!ready || !el || animation.current || drag.current) return;
    const end = -step * el.clientHeight;
    const finish = () => {
      if (step) advance(step);
      else {
        el.style.transform = "";
        animation.current?.cancel();
        animation.current = null;
      }
    };
    if (
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      Math.abs(end - shift) < 2
    ) {
      finish();
      return;
    }
    const slide = el.animate(
      [{ transform: transform(shift) }, { transform: transform(end) }],
      {
        duration: step
          ? Math.max(175, 335 * (1 - Math.abs(shift) / el.clientHeight))
          : 185,
        easing: "cubic-bezier(.23,.8,.28,1)",
        fill: "forwards",
      },
    );
    animation.current = slide;
    slide.onfinish = () => {
      if (animation.current !== slide) return;
      finish();
    };
  }
  function endDrag(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const p = drag.current;
    if (!p || p.id !== event.pointerId) return;
    drag.current = null;
    const distance = Math.abs(p.shift);
    const speed = distance / Math.max(1, event.timeStamp - p.started);
    const change =
      !cancelled &&
      (distance > Math.min(event.currentTarget.clientHeight * 0.18, 90) ||
        (speed > 0.45 && distance > 24));
    settle(change ? -Math.sign(p.shift) : 0, p.shift);
  }
  const gestures = {
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (!event.isPrimary || event.button !== 0) return;
      skipClick.current = !!animation.current;
      if (!ready || animation.current) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {
        id: event.pointerId,
        origin: event.clientY,
        shift: 0,
        started: event.timeStamp,
      };
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const p = drag.current;
      if (!p || event.pointerId !== p.id || !track.current) return;
      const height = event.currentTarget.clientHeight;
      p.shift = Math.min(height, Math.max(-height, event.clientY - p.origin));
      if (Math.abs(p.shift) > 6) skipClick.current = true;
      if (skipClick.current) track.current.style.transform = transform(p.shift);
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      endDrag(event);
    },
    onPointerCancel(event: PointerEvent<HTMLButtonElement>) {
      endDrag(event, true);
    },
    onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
      endDrag(event, true);
    },
  };
  function onWheel(event: React.WheelEvent) {
    if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY))
      return;
    const w = wheel.current;
    if (event.timeStamp - w.last > 165 || w.sum * event.deltaY < 0) {
      w.sum = 0;
      w.blocked = false;
    }
    w.last = event.timeStamp;
    w.sum += event.deltaY * (event.deltaMode ? 24 : 1);
    if (!w.blocked && Math.abs(w.sum) >= 32) {
      w.blocked = true;
      settle(Math.sign(w.sum));
    }
  }
  return { trigger, track, gestures, skipClick, onWheel, move: settle };
}
