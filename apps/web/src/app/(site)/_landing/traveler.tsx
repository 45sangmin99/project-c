import { useEffect, type RefObject } from 'react';
import {
  animate,
  motion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { JumpCat } from './jump-cat';
import {
  ANTICIPATION,
  poseFrame,
  HANDOFF,
  MONITOR_HANDOFF,
  flightTransform,
  keepPortrait,
  planFlight,
  sceneAt,
  SCENES,
  type Stage,
} from './journey';
import { ORCA_DONE } from './orca-timing';
import type { Playback } from './use-arrival';

interface TravelerProps extends Playback {
  readonly stageRef: RefObject<HTMLElement | null>;
}

export function Traveler({
  stageRef,
  flight,
  time,
  visited,
  resting,
}: TravelerProps) {
  const { scrollY } = useScroll();
  const camera = useSpring(scrollY, {
    stiffness: 520,
    damping: 43,
    mass: 0.85,
    skipInitialAnimation: true,
  });
  useEffect(() => {
    const root = stageRef.current;
    if (!root) {
      return;
    }
    const targets = SCENES.map((scene) => {
      const element = root.querySelector(`[data-landing="${scene}"]`);
      if (!element) {
        throw new Error(`착지 위치를 찾을 수 없습니다. ${scene}`);
      }
      return { scene, element };
    });
    const measure = (): Stage => ({
      top: root.getBoundingClientRect().top + window.scrollY,
      height: window.innerHeight,
      width: document.documentElement.clientWidth,
      anchors: targets.map(({ scene, element }) => {
        const rect = element.getBoundingClientRect();
        return {
          scene,
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2 + window.scrollY,
          width: rect.width,
        };
      }),
    });
    let stage = measure();
    let previousScroll = window.scrollY;
    let active = sceneAt(stage, previousScroll, 0);
    let pending: number | undefined;
    let direction: 'up' | 'down' = 'down';

    function play(isIntro = false) {
      pending = undefined;
      if (active === stage.anchors.length) {
        return;
      }
      const next = planFlight(
        stage,
        active,
        isIntro ? 'intro' : direction,
        window.scrollY,
      );
      camera.jump(window.scrollY);
      flight.set(next);
      const delay = isIntro ? ANTICIPATION : 0;
      time.jump(-next.duration - delay);
      const end = next.anchor.scene === 'orca' ? ORCA_DONE : 1.3;
      animate(time, end, {
        duration: next.duration + delay + end,
        ease: 'linear',
      });
    }

    function update(scroll: number) {
      const previous = resting.get();
      if (previous && !keepPortrait(stage, previous, scroll, previousScroll)) {
        resting.set(null);
      }
      previousScroll = scroll;
      const next = sceneAt(stage, scroll, active);
      if (next === active && pending === undefined) {
        return;
      }
      if (next !== active) {
        direction = next > active ? 'down' : 'up';
        const source = flight.get()?.anchor.scene;
        resting.set(
          source && keepPortrait(stage, source, scroll) ? source : null,
        );
        flight.set(null);
        visited.set(Math.max(visited.get(), active, next - 1));
        time.jump(ORCA_DONE);
        active = next;
      }
      window.clearTimeout(pending);
      if (Math.abs(scrollY.getVelocity()) > stage.height * 1.35) {
        pending = window.setTimeout(play, 90);
      } else {
        play();
      }
    }
    function resize() {
      stage = measure();
      const current = flight.get();
      if (current) {
        const index = SCENES.indexOf(current.anchor.scene);
        flight.set({
          ...current,
          top: stage.top,
          anchor: stage.anchors[index],
        });
      }
      update(window.scrollY);
    }
    visited.set(active - 1);
    play(active === 0 && window.scrollY === 0);
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    for (const { element } of targets) {
      observer.observe(element);
    }
    window.addEventListener('resize', resize);
    const unsubscribe = scrollY.on('change', update);
    return () => {
      unsubscribe();
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.clearTimeout(pending);
      time.jump(ORCA_DONE);
      flight.set(null);
      resting.set(null);
    };
  }, [flight, scrollY, stageRef, time, visited, resting, camera]);

  const frame = useTransform(() => {
    const current = flight.get();
    const elapsed = time.get();
    return current ? poseFrame(current, elapsed) : 48;
  });
  const position = useTransform(() => (time.get() < 0 ? 'fixed' : 'absolute'));
  const transform = useTransform(() => {
    const current = flight.get();
    const elapsed = time.get();
    const filtered = camera.get();
    const actual = scrollY.get();
    const scroll =
      filtered +
      (actual - filtered) * Math.min(1, Math.max(0, 1 + elapsed / 0.13));
    return current && elapsed < MONITOR_HANDOFF[1] + 0.02
      ? flightTransform(current, elapsed, scroll)
      : 'none';
  });
  const opacity = useTransform(() => {
    const current = flight.get();
    const elapsed = time.get();
    if (!current) {
      return 0;
    }
    const [, end] =
      current.anchor.scene === 'webcam' ? MONITOR_HANDOFF : HANDOFF;
    return 1 - Math.min(1, Math.max(0, (elapsed - end) / 0.016));
  });
  const visibility = useTransform(() =>
    opacity.get() > 0 ? 'visible' : 'hidden',
  );
  return (
    <motion.div
      aria-hidden="true"
      style={{ position }}
      className="pointer-events-none inset-0 z-10 overflow-clip"
    >
      <motion.svg
        viewBox="0 0 106 106"
        className="absolute top-0 left-0 origin-top-left overflow-visible drop-shadow-[0_1px_2px_#ffffff66]"
        width="106"
        height="106"
        style={{ transform, opacity, visibility }}
      >
        <JumpCat frame={frame} flight={flight} />
      </motion.svg>
    </motion.div>
  );
}
