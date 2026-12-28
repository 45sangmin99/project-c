import {
  cubicBezier,
  easeInOut,
  motion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { IMPACT, jumpY, LANDING, TAKEOFF, type Scene } from './spinx-scene';

const POSES = [1.09, TAKEOFF - 0.035, 1.46, 1.76, 2.04, LANDING];
const BODY = [
  'M27 55 C18 70 14 80 21 94 Q10 101 16 106 L63 106 Q74 105 75 89 C79 67 62 56 54 53 Z',
  'M28 73 C14 79 15 96 20 98 Q13 102 19 106 L73 106 Q85 103 82 92 C76 72 56 76 51 65 Z',
  'M42 39 C34 51 23 66 24 76 Q24 86 32 86 L47 83 Q57 79 60 63 C62 56 67 43 64 36 Z',
  'M60 32 C46 32 23 43 20 56 Q16 68 29 72 L44 73 Q58 67 74 52 C80 46 81 41 81 36 Z',
  'M38 46 C22 45 11 60 14 73 Q16 85 25 86 L57 86 Q69 80 68 65 C64 51 57 50 50 48 Z',
  'M26 48 C16 59 15 80 21 89 Q23 98 31 98 L60 98 Q72 89 70 73 C69 59 60 50 54 45 Z',
];
const TAIL = [
  'M62 100 C86 103 97 91 93 73 C91 66 88 59 96 52',
  'M67 99 C99 105 101 76 86 72 C72 68 75 52 84 50',
  'M48 80 C76 87 72 108 58 111 C39 116 42 129 29 125',
  'M40 73 C10 82 6 66 4 53 C2 45 -4 39 -11 44',
  'M33 58 C11 52 9 67 -8 62 C-21 58 -22 45 -36 54',
  'M22 69 C-3 70 4 43 -8 43 C-18 43 -24 54 -29 43',
  'M29 86 C3 97 -13 75 -5 61 C0 53 -2 47 -6 43',
];
const BACK_LEG = [
  'M55 84 Q68 96 55 100 L43 100',
  'M62 88 Q76 97 57 100 L44 100',
  'M40 71 Q37 91 26 98 L17 104',
  'M36 63 Q24 77 16 84 L5 87',
  'M33 62 Q13 78 29 88 L36 88',
  'M28 69 Q19 88 27 98 L36 100',
];
const FRONT_LEG = [
  'M31 66 Q32 81 29 96 L20 100',
  'M43 82 Q32 89 41 99 L32 100',
  'M54 41 Q80 42 94 24 L100 15',
  'M64 47 Q81 62 103 52 L118 48',
  'M52 60 Q69 68 74 84 L77 94',
  'M54 64 Q59 83 56 98 L62 100',
];

const FAR_FRONT_LEG = [
  FRONT_LEG[0],
  'M48 78 Q43 92 51 98 L55 100',
  'M52 51 Q78 61 93 48 L103 40',
  'M58 53 Q67 69 90 71 L100 68',
  'M45 59 Q54 74 52 80 L56 91',
  'M40 64 Q38 88 37 98 L43 100',
];

interface SpinxCatProps {
  readonly time: MotionValue<number>;
  readonly scene: MotionValue<Scene>;
}

export function SpinxCat({ time, scene }: SpinxCatProps) {
  const opacity = useTransform(time, [0, 0.17, LANDING, IMPACT], [0, 1, 1, 0], {
    ease: easeInOut,
  });
  const size = useTransform(
    time,
    [0, 0.25, 0.44, TAKEOFF, 1.85, 2.09, LANDING, IMPACT],
    [0.56, 1.044, 1, 1, 0.61, 0.44, 0.26, 0.018],
    {
      ease: [
        cubicBezier(0.22, 0, 0.15, 1),
        easeInOut,
        easeInOut,
        easeInOut,
        easeInOut,
        easeInOut,
        easeInOut,
      ],
    },
  );
  const travel = useTransform(time, [TAKEOFF, LANDING], [0, 1], {
    ease: cubicBezier(0.38, 0, 0.57, 1),
  });
  const transform = useTransform(() => {
    const frame = scene.get();
    const x = 46 + travel.get() * 151;
    const y = 56 + (394 * jumpY(frame, time.get())) / frame.logo;
    return `translate(${x}px, ${y}px) scale(${size.get()}) translate(-46px, -106px)`;
  });
  const headX = useTransform(time, POSES, [0, 7, 17, 31, 15, 1], {
    ease: easeInOut,
  });
  const headY = useTransform(time, POSES, [0, 20, -14, -13, 3, 5], {
    ease: easeInOut,
  });
  const angle = useTransform(time, POSES, [0, 7, -15, 9, 13, 0], {
    ease: easeInOut,
  });
  const headScale = useTransform(time, POSES, [1, 1, 0.86, 0.84, 0.94, 1], {
    ease: easeInOut,
  });
  const body = useTransform(time, POSES, BODY, { ease: easeInOut });
  const tail = useTransform(
    time,
    [1.09, TAKEOFF - 0.035, 1.43, 1.59, 1.84, 2.09, LANDING],
    TAIL,
    { ease: easeInOut },
  );
  const back = useTransform(time, POSES, BACK_LEG, { ease: easeInOut });
  const front = useTransform(time, POSES, FRONT_LEG, { ease: easeInOut });
  const farFront = useTransform(time, POSES, FAR_FRONT_LEG, {
    ease: easeInOut,
  });
  const backY = useTransform(time, POSES, [0, 0, -4, 10, 2, 0], {
    ease: easeInOut,
  });
  const farBack = useTransform(time, POSES, [0, 8, 12, 13, 9, 7], {
    ease: easeInOut,
  });
  const haunch = useTransform(time, [1.09, 1.3], [1, 0]);
  const eyes = useTransform(time, [1.15, 1.25, 1.36], [1, 0.15, 1], {
    ease: easeInOut,
  });

  return (
    <motion.g style={{ transform, transformOrigin: '0px 0px', opacity }}>
      <g
        stroke="#151517"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeWidth="12"
      >
        <motion.path d={tail} />
        <motion.path d={back} style={{ x: farBack, y: backY }} />
        <motion.path d={back} />
        <motion.path d={farFront} />
        <motion.path d={front} />
      </g>
      <motion.path d={body} />
      <motion.path
        style={{ opacity: haunch }}
        fill="#fff"
        d="M57 73Q43 79 49 97Q38 97 38 106H33Q33 96 43 93Q40 78 57 73"
      />
      <motion.g style={{ x: headX, y: headY, rotate: angle, scale: headScale }}>
        <CatFace eyes={eyes} />
      </motion.g>
    </motion.g>
  );
}

export const CAT_HEAD =
  'M11 7Q10 2 15 5L35 18Q44 16 53 18L73 5Q78 2 77 8L75 35Q80 52 62 61Q45 69 27 62Q9 54 13 35Z';

export function CatFace({ eyes }: { readonly eyes?: MotionValue<number> }) {
  return (
    <>
      <path d={CAT_HEAD} />
      <motion.g style={{ scaleY: eyes }}>
        <path
          fill="#fff"
          d="M22 36Q34 34 39 44Q25 47 22 36M66 36Q54 34 49 44Q63 47 66 36"
        />
        <path d="M33 36q3 5 0 10q-3-5 0-10m22 0q3 5 0 10q-3-5 0-10" />
      </motion.g>
      <path fill="#fff" d="M40 49H48L44 53Z" />
    </>
  );
}
