import type { ReactNode } from 'react';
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
// 도우미는 앉아 있는 대신 앞발을 접고 있다가 같은 발구름 자세로 이어진다.
const loaf = poseSampler([
  {
    ...JUMP[0],
    headX: 15,
    headY: 19,
    body: 'M24 43C-5 40 -26 64 -25 88Q-24 106 -7 106L83 106Q99 101 94 86C96 68 79 48 64 48Q48 44 24 43Z',
    tail: 'M11 97C-20 105 -38 94 -38 77C-38 65 -32 58 -42 49',
    hind: 'M19 81Q10 94 22 100L36 100',
    fore: 'M73 85Q72 98 78 100L89 100',
    farFore: 'M47 84Q44 96 44 100L52 100',
    highlight: 0,
  },
  { ...JUMP[1], headY: 18, highlight: 0 },
  JUMP[2],
]);
const sitting = poseSampler([contact, ...SIT]);
const curling = poseSampler([contact, ...TUCK]);

function track<Key extends keyof Pose>(key: Key) {
  const jump = jumping(key);
  const sit = sitting(key);
  const tuck = curling(key);
  const rest = loaf(key);
  return (frame: number, monitor: boolean, fromLoaf = false) => {
    if (fromLoaf && frame <= 8) {
      return rest(frame);
    }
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
  readonly face?: (eyes: MotionValue<number>) => ReactNode;
  readonly fromLoaf?: boolean;
  readonly flight?: MotionValue<Flight | null>;
}

export function JumpCat({ frame, flight, face, fromLoaf }: JumpCatProps) {
  const monitor = useTransform(
    () => !flight || flight.get()?.anchor.scene === 'webcam',
  );
  const tail = useTransform(() =>
    tailPath(frame.get(), monitor.get(), fromLoaf),
  );
  const body = useTransform(() =>
    bodyPath(frame.get(), monitor.get(), fromLoaf),
  );
  const hind = useTransform(() =>
    hindPath(frame.get(), monitor.get(), fromLoaf),
  );
  const farHind = useTransform(() =>
    farHindPath(frame.get(), monitor.get(), fromLoaf),
  );
  const fore = useTransform(() =>
    forePath(frame.get(), monitor.get(), fromLoaf),
  );
  const farFore = useTransform(() =>
    farForePath(frame.get(), monitor.get(), fromLoaf),
  );
  const x = useTransform(() => headX(frame.get(), monitor.get(), fromLoaf));
  const y = useTransform(() => headY(frame.get(), monitor.get(), fromLoaf));
  const rotate = useTransform(() =>
    headRoll(frame.get(), monitor.get(), fromLoaf),
  );
  const scale = useTransform(() =>
    headScale(frame.get(), monitor.get(), fromLoaf),
  );
  const eyes = useTransform(() =>
    eyelids(frame.get(), monitor.get(), fromLoaf),
  );
  const haunch = useTransform(() =>
    highlight(frame.get(), monitor.get(), fromLoaf),
  );
  const haunchX = useTransform(() => hip(frame.get(), monitor.get(), fromLoaf));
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
        <motion.path d={tail} data-tail="" />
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
        {face ? face(eyes) : <CatFace eyes={eyes} />}
      </motion.g>
    </g>
  );
}
