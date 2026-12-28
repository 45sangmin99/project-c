'use client';

import {
  animate,
  cubicBezier,
  motion,
  type MotionValue,
  useMotionValue,
  useTransform,
} from 'motion/react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { SpinxDisplay } from './spinx-display';
import { SpinxLogo } from './spinx-logo';
import {
  IMPACT,
  compression,
  edgeBlur,
  frameOffset,
  frameScale,
  lockScale,
  TURN,
  ENTRY,
  DURATION,
  wallpaperScaleY,
  frameScene,
  LANDING,
  monitorRise,
} from './spinx-scene';

const LIFT = cubicBezier(0.48, 0, 0.19, 1);
const EASE = cubicBezier(0.33, 0, 0.3, 1);

function playKeys(time: MotionValue<number>) {
  const keys = new Audio('/yeoul/spinx-keys.wav');
  keys.addEventListener(
    'playing',
    () => {
      if (time.get() > 0.08) {
        keys.currentTime = Math.min(time.get(), keys.duration);
      }
    },
    { once: true },
  );
  function resume() {
    if (keys.paused && time.get() < 0.74) {
      keys.play().catch(() => keys.pause());
    }
  }
  resume();
  window.addEventListener('pointerup', resume, { once: true });
  return () => {
    window.removeEventListener('pointerup', resume);
    keys.pause();
  };
}

interface SpinxIntroProps {
  readonly children: ReactNode;
}

export function SpinxIntro({ children }: SpinxIntroProps) {
  const [isPlaying, setIsPlaying] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const time = useMotionValue(0);
  const scene = useMotionValue(frameScene(1, 1));

  const rise = useTransform(() => monitorRise(time.get()));
  const camera = useTransform(() => frameScale(time.get(), scene.get()));
  const logoWidth = useTransform(() => scene.get().logo);
  const displayWidth = useTransform(() => scene.get().displayWidth);
  const displayHeight = useTransform(() => scene.get().displayHeight);
  const displayOpacity = useTransform(time, [1.37, 1.75], [0, 1], {
    ease: EASE,
  });
  const brightness = useTransform(
    time,
    [LANDING + 0.02, LANDING + 0.46],
    [0, 1],
    { ease: LIFT },
  );
  const tilt = useTransform(time, [IMPACT, TURN, ENTRY], [0, -2.25, 0], {
    ease: EASE,
  });
  const rotateX = useTransform(() => 11 * (rise.get() - 1) + tilt.get());
  const y = useTransform(() => frameOffset(time.get(), scene.get()));
  const scale = useTransform(() => camera.get() * (0.78 + rise.get() * 0.22));
  const scaleY = useTransform(() => 1 - compression(time.get()));
  const contentScale = useTransform(
    () => lockScale(time.get(), scene.get()) / camera.get(),
  );
  const blur = useTransform(() => edgeBlur(time.get()));
  const wallpaperFit = useTransform(() =>
    wallpaperScaleY(scene.get(), scale.get(), y.get()),
  );

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    if (!isPlaying) {
      stage
        .querySelector<HTMLInputElement>('.yl-entry input')
        ?.focus({ preventScroll: true });
      return;
    }
    function finish() {
      setIsPlaying(false);
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) {
      finish();
      return;
    }

    function resize() {
      if (stage && stage.clientWidth && stage.clientHeight) {
        scene.set(frameScene(stage.clientWidth, stage.clientHeight));
      }
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    function skip(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish();
      }
    }
    window.addEventListener('keydown', skip);
    reduced.addEventListener('change', finish);
    const stopKeys = playKeys(time);
    const playback = animate(time, DURATION, {
      duration: DURATION,
      ease: 'linear',
      onComplete: finish,
    });
    return () => {
      playback.stop();
      stopKeys();
      observer.disconnect();
      window.removeEventListener('keydown', skip);
      reduced.removeEventListener('change', finish);
    };
  }, [isPlaying, scene, time]);

  return (
    <div
      ref={stageRef}
      inert={isPlaying}
      className={
        isPlaying
          ? 'fixed inset-x-0 top-0 flex h-dvh items-center justify-center overflow-clip bg-surface'
          : 'contents'
      }
    >
      {isPlaying && (
        <motion.div
          aria-hidden="true"
          className="absolute z-10"
          style={{ width: logoWidth }}
        >
          <SpinxLogo time={time} scene={scene} rise={rise} />
        </motion.div>
      )}
      <motion.div
        className={
          isPlaying
            ? 'relative shrink-0 [&_.yl]:absolute [&_.yl]:h-full [&_.yl-lock]:m-auto [&_.yl-lock]:h-dvh [&_.yl-lock]:w-screen [&_.yl-lock]:[transform:scale(var(--spinx-content))] [&_.yl-tide]:[transform:scaleY(var(--spinx-fit))]'
            : 'contents'
        }
        style={{
          width: displayWidth,
          height: displayHeight,
          opacity: displayOpacity,
          transformPerspective: displayWidth,
          rotateX,
          y: isPlaying ? y : 0,
          scale: isPlaying ? scale : 1,
          scaleY: isPlaying ? scaleY : 1,
        }}
      >
        {isPlaying && <SpinxDisplay time={time} blur={blur} />}
        <motion.div
          className={isPlaying ? 'absolute inset-0' : 'contents'}
          style={{
            opacity: brightness,
            '--spinx-fit': wallpaperFit,
            '--spinx-content': contentScale,
          }}
        >
          {children}
        </motion.div>
      </motion.div>
      {isPlaying && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: blur,
            backdropFilter: 'blur(var(--space-6))',
            maskImage:
              'radial-gradient(ellipse closest-side, transparent 48%, #0004 78%, black 120%)',
          }}
        />
      )}
    </div>
  );
}
