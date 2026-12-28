import {
  easeInOut,
  motion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { LANDING, SCREEN, WEBCAM } from './spinx-scene';

interface SpinxDisplayProps {
  readonly time: MotionValue<number>;
}

export function SpinxDisplay({ time }: SpinxDisplayProps) {
  const glow = useTransform(
    time,
    [LANDING, LANDING + 0.11, LANDING + 0.44],
    [0, 1, 0],
    { ease: easeInOut },
  );
  const light = useTransform(
    time,
    [LANDING, LANDING + 0.08, LANDING + 0.42],
    [0, 1, 0.66],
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
        <linearGradient id="spinx-aluminum" x2="0" y2="1">
          <stop stopColor="#868991" />
          <stop offset=".21" stopColor="#f3f4f6" />
          <stop offset=".84" stopColor="#c7c9cf" />
          <stop offset="1" stopColor="#858990" />
        </linearGradient>
        <linearGradient id="spinx-stand" x2="0" y2="1">
          <stop stopColor="#41444a" />
          <stop offset=".3" stopColor="#8d9199" />
          <stop offset=".76" stopColor="#d4d6da" />
          <stop offset=".88" stopColor="#f3f4f5" />
          <stop offset="1" stopColor="#a6a9af" />
        </linearGradient>
        <linearGradient id="spinx-rim" x2="0.8" y2="1">
          <stop stopColor="#41444c" />
          <stop offset=".55" stopColor="#0c0e11" />
          <stop offset="1" stopColor="#23262c" />
        </linearGradient>
      </defs>
      <ellipse cx="180" cy="322" rx="145" ry="13" fill="url(#spinx-shadow)" />
      <ellipse cx="180" cy="322" rx="80" ry="4" fill="url(#spinx-shadow)" />
      <path
        d="M153 261h54l5 44q.6 4 5 6l17 7H126l17-7q4.4-2 5-6Z"
        fill="url(#spinx-stand)"
      />
      <path
        d="M126 318h108q0 4-4 4H130q-4 0-4-4Z"
        fill="url(#spinx-aluminum)"
      />
      <rect
        x="22.5"
        y="58.5"
        width="315"
        height="208"
        rx="5"
        fill="url(#spinx-rim)"
        stroke="#60636b"
        strokeWidth=".6"
      />
      <path
        d="M22.5 260h315v1.5a5 5 0 0 1-5 5h-305a5 5 0 0 1-5-5Z"
        fill="url(#spinx-aluminum)"
      />
      <rect
        x="26"
        y="62"
        width="308"
        height="197"
        rx="1"
        fill="url(#spinx-sleep)"
      />
      <g transform={`translate(${WEBCAM.x} ${WEBCAM.y})`}>
        <circle r="1.8" fill="#090b11" stroke="#464853" strokeWidth=".25" />
        <motion.circle
          r="9"
          fill="url(#spinx-wake)"
          style={{ opacity: glow }}
        />
        <motion.circle r="1.12" fill="#cbf4ff" style={{ opacity: light }} />
      </g>
    </svg>
  );
}
