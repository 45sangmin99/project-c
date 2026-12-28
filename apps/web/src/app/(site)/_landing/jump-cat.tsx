import {
  motion,
  transform,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { CAT_HEAD, CatFace } from '@/app/(focus)/prototype/yeoul/spinx-cat';
import { JUMP, SIT, TUCK } from './cat-poses';
import type { Flight } from './journey';

type Pose = (typeof JUMP)[number];

function poseSampler(poses: Pose[]) {
  const frames = poses.map((pose) => pose.frame);
  return function sample<Key extends keyof Pose>(key: Key) {
    return transform(
      frames,
      poses.map((pose) => pose[key]),
    );
  };
}
const contact = JUMP[JUMP.length - 1];
const jumping = poseSampler(JUMP);
const sitting = poseSampler([contact, ...SIT]);
const curling = poseSampler([contact, ...TUCK]);

function track<Key extends keyof Pose>(key: Key) {
  const jump = jumping(key);
  const sit = sitting(key);
  const tuck = curling(key);
  return (frame: number, monitor: boolean) => {
    if (frame <= contact.frame) {
      return jump(frame);
    }
    return monitor ? sit(frame) : tuck(frame);
  };
}
const tailPath = track('tail');
const bodyPath = track('body');
const hindPath = track('hind');
const farHindPath = track('farHind');
const forePath = track('fore');
const farForePath = track('farFore');
const headX = track('headX');
const headY = track('headY');
const headRoll = track('roll');
const headScale = track('scale');
const eyelids = track('eyes');
const highlight = track('highlight');
const hip = track('hip');

interface JumpCatProps {
  readonly frame: MotionValue<number>;
  readonly flight?: MotionValue<Flight | null>;
}

export function JumpCat({ frame, flight }: JumpCatProps) {
  const monitor = useTransform(
    () => !flight || flight.get()?.anchor.scene === 'webcam',
  );
  const tail = useTransform(() => tailPath(frame.get(), monitor.get()));
  const body = useTransform(() => bodyPath(frame.get(), monitor.get()));
  const hind = useTransform(() => hindPath(frame.get(), monitor.get()));
  const farHind = useTransform(() => farHindPath(frame.get(), monitor.get()));
  const fore = useTransform(() => forePath(frame.get(), monitor.get()));
  const farFore = useTransform(() => farForePath(frame.get(), monitor.get()));
  const x = useTransform(() => headX(frame.get(), monitor.get()));
  const y = useTransform(() => headY(frame.get(), monitor.get()));
  const rotate = useTransform(() => headRoll(frame.get(), monitor.get()));
  const scale = useTransform(() => headScale(frame.get(), monitor.get()));
  const eyes = useTransform(() => eyelids(frame.get(), monitor.get()));
  const haunch = useTransform(() => highlight(frame.get(), monitor.get()));
  const haunchX = useTransform(() => hip(frame.get(), monitor.get()));
  const outline = useTransform(() => {
    const pose = frame.get();
    return monitor.get() ? 0 : pose;
  });
  const strokeOpacity = useTransform(
    outline,
    [36, 41, 44, 48],
    [0, 0.94, 0.76, 0],
  );
  const curlLine = useTransform(
    outline,
    [36, 41, 44, 48],
    [
      'M36 87C41 92 52 94 56 90Q59 89 59 86M24 91Q18 78 22 72',
      'M41 17C8 15 -4 79 45 84Q61 85 72 75M23 51Q19 73 47 74',
      'M44 21C7 12 -3 79 46 80Q59 81 71 71M21 48Q21 69 47 70',
      'M31 40C28 60 52 59 59 48Q60 46 58 40M34 44Q36 51 43 51',
    ],
  );
  return (
    <g fill="#151517">
      <g
        stroke="#151517"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeWidth="12"
      >
        <motion.path d={tail} />
        <motion.path d={farHind} />
        <motion.path d={hind} />
        <motion.path d={farFore} />
        <motion.path d={fore} />
      </g>
      <motion.path d={body} />
      <motion.g style={{ x: haunchX, opacity: haunch }}>
        <path
          transform="scale(-1 1)"
          fill="#fff"
          d="M57 73Q43 79 49 97Q38 97 38 106H33Q33 96 43 93Q40 78 57 73"
        />
      </motion.g>
      <motion.path
        d={curlLine}
        stroke="#fff"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        style={{ opacity: strokeOpacity }}
      />
      <motion.g
        style={{
          x,
          y,
          rotate,
          scale,
          originX: '44px',
          originY: '35px',
          transformBox: 'view-box',
        }}
      >
        <motion.path
          d={CAT_HEAD}
          stroke="#fff"
          strokeWidth="6"
          strokeLinejoin="round"
          fill="none"
          style={{ opacity: strokeOpacity }}
        />
        <CatFace eyes={eyes} />
      </motion.g>
    </g>
  );
}
