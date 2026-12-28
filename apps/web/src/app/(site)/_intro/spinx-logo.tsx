import {
  cubicBezier,
  easeInOut,
  motion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { SpinxCat } from './spinx-cat';
import type { Scene } from './spinx-scene';

const LETTERS = [
  {
    start: 0.3,
    path: 'M163 34c-.7-7-5.9-10-13.6-10-7.5 0-12.4 3.4-12.4 8.5 0 5.7 6.5 7.9 13 9.4l6.6 1.5c13.8 3.1 23.6 9.6 23.6 22 0 14.6-11.5 23.6-31.1 23.6-19.9 0-32.1-9.2-32.6-25.7h16.3c.7 8.2 7.3 12 16.6 12 8.2 0 13.9-3.5 13.9-9.3 0-5.2-5.1-7.7-14.4-9.9l-8.1-2c-13.5-3.2-20.8-10.2-20.8-21.2 0-13.8 12.4-23 29.7-23 17.9 0 29.1 9.5 29.4 24.1Z',
  },
  {
    start: 0.414,
    path: 'M188 30h15.8v9.7C207 32.7 213.2 29 221 29c14 0 23.8 11.6 23.8 30s-9.7 30-23.8 30c-8.4 0-14-4.3-16.8-10.3V109H188Zm16 29c0 10.5 4.6 17 12.2 17 7.7 0 12.1-6.5 12.1-17s-4.4-17-12.1-17C208.6 42 204 48.5 204 59Z',
  },
  {
    start: 0.493,
    path: 'M252 11h16v26c3.5-5.4 9.8-8 17-8 13 0 20 8 20 22v37h-16V54c0-8-3-12-10-12-7 0-11 5-11 13v33h-16Z',
  },
  {
    start: 0.55,
    path: 'M252.2 30h16.2v58h-16.2Zm-.9-16.4a9 9 0 1 1 18 0 9 9 0 1 1-18 0Z',
  },
  {
    start: 0.635,
    path: 'M278 30h15.6v10.2C296.6 33 303 29 311.5 29c12.4 0 20.3 8.4 20.3 22.1V88h-16.2V54.1c0-7.6-3.6-11.8-10.2-11.8-6.8 0-11.2 4.6-11.2 12.5V88H278Z',
  },
  {
    start: 0.734,
    path: 'M335 30h18.3l9.8 19.4L373.4 30H391l-18 28.4L391.6 88h-18.4l-10.6-19.8L352 88h-18.1l18.9-29.5Z',
  },
];

interface SpinxLogoProps {
  readonly time: MotionValue<number>;
  readonly scene: MotionValue<Scene>;
  readonly rise: MotionValue<number>;
}

interface LetterProps {
  readonly time: MotionValue<number>;
  readonly path: string;
  readonly start: number;
  readonly index: number;
}

function Letter({ time, path, start, index }: LetterProps) {
  const hit = 1.535 + index * 0.041;
  const opacity = useTransform(
    time,
    [start, start + 0.12, hit + 0.14, hit + 0.335],
    [0, 1, 1, 0],
    { ease: easeInOut },
  );
  const scale = useTransform(
    time,
    [hit, hit + 0.1, hit + 0.35],
    [1, 1.025, 0.12],
    { ease: easeInOut },
  );
  const y = useTransform(
    time,
    [
      start,
      start + 0.14,
      start + 0.24,
      hit,
      hit + 0.16,
      hit + 0.26,
      hit + 0.36,
    ],
    [13, -1.6, 0, 0, -62, -43, -75],
    { ease: easeInOut },
  );
  return (
    <motion.path d={path} fillRule="evenodd" style={{ opacity, y, scale }} />
  );
}

export function SpinxLogo({ time, scene, rise }: SpinxLogoProps) {
  const x = useTransform(time, [0.21, 0.85], [142, 0], {
    ease: cubicBezier(0.4, 0, 0.24, 1),
  });

  const lift = useTransform(() => {
    const frame = scene.get();
    const edge = frame.webcamY + (1 - rise.get()) * frame.rise;
    const gap = (394 * edge) / frame.logo - 48;
    const blend = Math.max(0, 36 - Math.abs(gap));
    return Math.min(0, gap) - (blend * blend) / 144;
  });
  const drift = useTransform(time, [1.53, 1.99], [0, 32], { ease: easeInOut });
  return (
    <svg
      viewBox="0 0 394 112"
      className="block w-full overflow-visible"
      fill="#151517"
    >
      <motion.g style={{ x }}>
        <motion.g style={{ x: drift, y: lift }}>
          <g transform="translate(117 0) scale(.82 1) translate(-117 0)">
            {LETTERS.map(({ path, start }, index) => (
              <g
                key={start}
                transform={index >= 3 ? 'translate(60 0)' : undefined}
              >
                <Letter path={path} index={index} start={start} time={time} />
              </g>
            ))}
          </g>
        </motion.g>
        <SpinxCat time={time} scene={scene} />
      </motion.g>
    </svg>
  );
}
