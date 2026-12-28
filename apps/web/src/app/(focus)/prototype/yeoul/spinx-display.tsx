import {
  easeInOut,
  motion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { LANDING, SCREEN, WEBCAM } from './spinx-scene';

interface SpinxDisplayProps {
  readonly time: MotionValue<number>;
  readonly blur: MotionValue<number>;
  readonly lightColor?: string;
}

export function SpinxDisplay({ time, blur, lightColor }: SpinxDisplayProps) {
  const near = useTransform(blur, [0, 1], [1, 1.013]);
  const far = useTransform(blur, [0, 1], [1, 1.028]);
  const glow = useTransform(
    time,
    [LANDING, LANDING + 0.11, LANDING + 0.44],
    [0, 1, 0],
    { ease: easeInOut },
  );
  const light = useTransform(
    time,
    [LANDING, LANDING + 0.08, LANDING + 0.42],
    [0, 1, lightColor ? 1 : 0.66],
    { ease: easeInOut },
  );
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full overflow-visible"
      viewBox={`${SCREEN.x} ${SCREEN.y} ${SCREEN.width} ${SCREEN.height}`}
    >
      <defs>
        <radialGradient id="spinx-shadow">
          <stop stopColor="#111627" stopOpacity=".29" />
          <stop offset=".4" stopColor="#536082" stopOpacity=".09" />
          <stop offset="1" stopColor="#636e88" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="spinx-sleep" x1=".08" y1="0" x2=".85" y2=".95">
          <stop stopColor="#46505e" />
          <stop offset=".31" stopColor="#252a36" />
          <stop offset=".72" stopColor="#10131b" />
          <stop offset="1" stopColor="#181b25" />
        </linearGradient>
        <radialGradient id="spinx-wake">
          <stop stopColor="#fff" />
          <stop offset=".18" stopColor="#9be5ff" stopOpacity=".8" />
          <stop offset=".48" stopColor="#6fbaff" stopOpacity=".27" />
          <stop offset="1" stopColor="#778aff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="180" cy="322" rx="145" ry="13" fill="url(#spinx-shadow)" />
      <ellipse cx="180" cy="322" rx="80" ry="4" fill="url(#spinx-shadow)" />
      <rect x="26" y="62" width="308" height="197" fill="url(#spinx-sleep)" />
      <motion.g style={{ opacity: blur }}>
        <motion.use
          href="#spinx-monitor"
          opacity=".12"
          style={{
            scale: far,
            transformBox: 'view-box',
            transformOrigin: 'center',
          }}
        />
        <motion.use
          href="#spinx-monitor"
          opacity=".26"
          style={{
            scale: near,
            transformBox: 'view-box',
            transformOrigin: 'center',
          }}
        />
      </motion.g>
      <image
        id="spinx-monitor"
        href="/yeoul/spinx-monitor.png"
        width="360"
        height="360"
      />
      <g transform={`translate(${WEBCAM.x} ${WEBCAM.y})`}>
        <circle r="1.8" fill="#090b11" stroke="#464853" strokeWidth=".25" />
        <motion.circle
          r="9"
          fill="url(#spinx-wake)"
          style={{ opacity: glow }}
        />
        <motion.circle
          r={lightColor ? 1.45 : 1.12}
          fill={lightColor ?? '#cbf4ff'}
          style={{ opacity: light }}
        />
      </g>
    </svg>
  );
}
