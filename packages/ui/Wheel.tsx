import { useLayoutEffect, useRef } from "react";
import { Glyph } from "./Glyph";
type Props = {
  label: string;
  right?: boolean;
  items: { title: string; art: number }[];
  selected: number;
  select: (i: number) => void;
  open: (i: number) => void;
  openOnClick?: boolean;
};
export function Wheel(props: Props) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const moveTo = useRef<(i: number) => void>(() => {});
  const count = props.items.length,
    right = props.right;
  useLayoutEffect(() => {
    const el = root.current!;
    const buttons = Array.from(el.querySelectorAll("button"));
    const wrap = (i: number) => ((i % count) + count) % count;
    const offset = (i: number) => wrap(i + count / 2) - count / 2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let followingSelection = false;
    let pos = latest.current.selected,
      target = pos,
      index = pos,
      speed = 0,
      frame = 0,
      time = 0,
      timer = 0;
    let radius = 0,
      step = 0,
      center = 0,
      size = 0,
      limit = 0;
    let drag: {
      id: number;
      y: number;
      start: number;
      last: number;
      at: number;
      v: number;
      moved: boolean;
      button?: HTMLButtonElement;
    } | null = null;
    function draw() {
      const focused = wrap(Math.round(pos));
      if (index !== focused) {
        index = focused;
        // A direct pick already selected its destination. Don't preview passing items.
        if (!followingSelection) latest.current.select(index);
      }
      for (const [i, b] of buttons.entries()) {
        const distance = offset(i - pos),
          d = Math.abs(distance);
        b.hidden = d > limit;
        if (b.hidden) continue;
        // A fixed off-screen center keeps labels and tiles on the same arc.
        const angle = (distance * step) / radius;
        const x = center - radius * (1 - Math.cos(angle)) - size / 2;
        const sign = right ? -1 : 1;
        const fade = Math.min(1, Math.max(0, (limit - d) / (limit * 0.45)));
        b.style.transform =
          "translate3d(" +
          sign * x +
          "px," +
          radius * Math.sin(angle) +
          "px,0) rotate(var(--tilt))";
        b.style.setProperty("--tilt", sign * angle * 0.65 + "rad");
        b.style.setProperty("--gap", x + "px");
        b.style.opacity = String((1 - 0.061 * d) * fade);
        b.style.pointerEvents = fade < 0.12 ? "none" : "auto";
      }
    }
    function measure() {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      const small = w < 330;
      const narrow = !small && (w < 560 || w < h * 0.59);
      limit = h < 420 ? 3.45 : small || narrow ? 3.7 : 4.55;
      const inset = Math.min(h * 0.115, w * (narrow ? 0.15 : 0.196));
      const reach = h * 0.37,
        gap = Math.min(w * (narrow ? 0.173 : 0.204), h * 0.107, 92);
      radius = (reach * reach + inset * inset) / (2 * inset) + gap;
      center = inset + gap;
      step = h * (limit > 4 ? 0.112 : narrow ? 0.109 : 0.131);
      size = Math.min(w * (narrow ? 0.127 : 0.228), h * 0.078, 65);
      for (const [key, v] of Object.entries({
        rim: inset,
        radius: radius - gap,
        size,
        point: size * 0.77,
      })) {
        el.style.setProperty("--" + key, v + "px");
      }
      draw();
    }
    function tick(now: number) {
      const dt = time ? Math.min(48, now - time) : 16;
      time = now;
      const rate = reduce.matches ? 0.024 : 0.017;
      const diff = pos - target,
        decay = Math.exp(-rate * dt),
        slope = speed + diff * rate;
      pos = target + (diff + slope * dt) * decay;
      speed = (speed - rate * slope * dt) * decay;
      if (Math.abs(target - pos) < 0.002 && Math.abs(speed) < 0.0001) {
        pos = target;
        time = frame = speed = 0;
      } else frame = requestAnimationFrame(tick);
      draw();
    }
    function stop() {
      followingSelection = false;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      time = frame = speed = 0;
    }
    function move(n: number) {
      followingSelection = false;
      clearTimeout(timer);
      target = n;
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function focus(i: number) {
      move(pos + offset(i - pos));
    }
    moveTo.current = (i) => {
      if (index !== i) {
        focus(i);
        followingSelection = true;
      }
    };
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || drag || !e.deltaY) return;
      e.preventDefault();
      const raw =
        e.deltaMode === 1
          ? e.deltaY / 3
          : e.deltaMode === 2
            ? 3 * Math.sign(e.deltaY)
            : e.deltaY / 100;
      const n = Math.abs(raw);
      if (n >= 0.65 && n <= 1.28) move(Math.round(target) + Math.sign(raw));
      else move(target + Math.max(-3, Math.min(3, raw)));
      timer = window.setTimeout(() => move(Math.round(target)), 110);
    }
    function keys(e: KeyboardEvent) {
      if (
        !["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(e.key)
      )
        return;
      e.preventDefault();
      if (e.key === "Enter" || e.key === " ") latest.current.open(index);
      else if (e.key === "Home" || e.key === "End")
        focus(e.key === "Home" ? 0 : count - 1);
      else move(Math.round(target) + (e.key === "ArrowDown" ? 1 : -1));
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 || !e.isPrimary) return;
      stop();
      el.focus({ preventScroll: true });
      drag = {
        id: e.pointerId,
        y: e.clientY,
        start: pos,
        last: e.clientY,
        at: e.timeStamp,
        v: 0,
        moved: false,
        button: (e.target as Element).closest("button") ?? undefined,
      };
      el.setPointerCapture(e.pointerId);
    }
    function slide(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dy) < 5) return;
      drag.moved = true;
      drag.v = (drag.last - e.clientY) / Math.max(e.timeStamp - drag.at, 8);
      drag.at = e.timeStamp;
      drag.last = e.clientY;
      target = pos = drag.start - dy / step;
      draw();
    }
    function release(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return;
      const { button, moved, at, v } = drag;
      drag = null;
      if (!moved && button && e.type === "pointerup") {
        const i = buttons.indexOf(button);
        focus(i);
        if (index === i || latest.current.openOnClick) latest.current.open(i);
      } else
        move(
          Math.round(
            pos +
              (moved && e.timeStamp - at < 80
                ? Math.max(-2, Math.min(2, (v * 90) / step))
                : 0),
          ),
        );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    const events = new AbortController(),
      opts = { signal: events.signal };
    el.addEventListener("wheel", wheel, { ...opts, passive: false });
    el.addEventListener("keydown", keys, opts);
    el.addEventListener("pointerdown", down, opts);
    el.addEventListener("pointermove", slide, opts);
    for (const event of [
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const)
      el.addEventListener(event, release, opts);
    return () => {
      events.abort();
      observer.disconnect();
      stop();
    };
  }, [right, count]);
  useLayoutEffect(() => {
    moveTo.current(props.selected);
  }, [props.selected]);
  const prefix = right ? "server-" : "friend-";
  return (
    <div
      className="wheel"
      tabIndex={0}
      role="listbox"
      aria-label={props.label}
      aria-activedescendant={prefix + props.selected}
      ref={root}
    >
      <div className="track" />
      <div className="needle" />
      {props.items.map(({ art, title }, i) => (
        <button
          key={i}
          id={prefix + i}
          role="option"
          aria-selected={i === props.selected}
          tabIndex={-1}
          title={title}
          onClick={(e) => {
            if (e.detail === 0) {
              if (i === props.selected || props.openOnClick) props.open(i);
              else props.select(i);
            }
          }}
        >
          <Glyph id={art} server={right} />
          <span>{title}</span>
        </button>
      ))}
    </div>
  );
}
