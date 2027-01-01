import { useLayoutEffect, useRef } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { JumpCat } from '../_landing/jump-cat';
import {
  ANTICIPATION,
  MONITOR_HANDOFF,
  flightTransform,
  poseFrame,
  type Flight,
} from '../_landing/journey';
import styles from './home-agent.module.css';

function Headphones({ eyes }: { readonly eyes: MotionValue<number> }) {
  return (
    <g>
      <path
        fill="#101012"
        d="M4 43Q3 24 11 6Q14 -2 20 3L36 18Q44 16 53 18L69 3Q76 -2 79 9Q87 28 84 47Q81 70 45 70Q8 69 4 43"
      />
      <path
        d="M4 42C4 -1 83 -1 84 42"
        stroke="#00825d"
        strokeWidth="7"
        fill="none"
      />
      <ellipse cx="5" cy="44" rx="10" ry="16" fill="#00825d" />
      <ellipse cx="83" cy="44" rx="10" ry="16" fill="#00825d" />
      <motion.g
        style={{ scaleY: eyes, originY: '46px', transformBox: 'view-box' }}
      >
        <g className={styles.eyes}>
          <ellipse cx="30" cy="46" rx="12" ry="13" fill="white" />
          <ellipse cx="58" cy="46" rx="12" ry="13" fill="white" />
          <g className={styles.pupils} fill="#101012">
            <ellipse cx="34" cy="50" rx="5.4" ry="6.5" />
            <ellipse cx="54" cy="50" rx="5.4" ry="6.5" />
          </g>
        </g>
      </motion.g>
    </g>
  );
}

// 랜딩의 좌표계로 실제 버튼과 창 윗변을 잰다. 화면 위쪽에 여유가 없을 때만 궤적을 낮춘다.
function measure(track: HTMLElement): Flight | null {
  const rect = track.getBoundingClientRect();
  const style = getComputedStyle(track);
  const edge = parseFloat(style.getPropertyValue('--edge'));
  const perch = parseFloat(style.getPropertyValue('--perch')) + 1;
  if (!rect.height || !Number.isFinite(edge + perch)) return null;
  const size = perch < 60 ? 46 : 63;
  const startY = rect.bottom - 2 * edge - 36;
  const landingY = rect.top + perch;
  const apex = Math.min(
    startY,
    landingY - Math.min(46, Math.max(12, landingY - size * 2.25)),
  );
  const duration = Math.min(
    0.88,
    Math.max(
      0.52,
      (Math.sqrt(startY - apex) + Math.sqrt(landingY - apex)) /
        Math.sqrt(rect.height * 2.65),
    ),
  );
  return {
    top: 0,
    anchor: {
      scene: 'webcam',
      x: rect.width / 2,
      y: landingY,
      width: rect.width - 2 * edge,
    },
    size,
    startX: rect.width - 2 * edge - 32,
    startY,
    landingY,
    apex,
    duration,
    direction: 'up',
    facing: -1,
  };
}

export function ChatCat({
  open,
  typing,
}: {
  readonly open: boolean;
  readonly typing: boolean;
}) {
  const trackRef = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const flight = useMotionValue<Flight | null>(null);
  const progress = useMotionValue(open ? 1 : 0);
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const refresh = () => flight.set(measure(track));
    refresh();
    const observer = new ResizeObserver(refresh);
    observer.observe(track);
    return () => observer.disconnect();
  }, [flight]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const current = measure(track);
    flight.set(current);
    const end = open ? 1 : 0;
    if (!current) {
      progress.jump(end);
      return;
    }
    const duration = ANTICIPATION + current.duration + MONITOR_HANDOFF[0];
    if (reduced || progress.get() === end) {
      progress.jump(end);
      return;
    }
    const animation = animate(progress, end, {
      duration: duration * Math.abs(end - progress.get()) * (open ? 1 : 0.8),
      ease: 'linear',
    });
    return () => animation.stop();
  }, [flight, progress, open, reduced]);

  const time = useTransform(() => {
    const duration = flight.get()?.duration ?? 0;
    return (
      (progress.get() - 1) * (ANTICIPATION + duration + MONITOR_HANDOFF[0]) +
      MONITOR_HANDOFF[0]
    );
  });
  const frame = useTransform(() => {
    const current = flight.get();
    return current ? poseFrame(current, time.get()) : 1;
  });
  const transform = useTransform(() => {
    const current = flight.get();
    if (!current) {
      return 'none';
    }
    const origin = current.landingY - current.top;
    // 발구름 직전부터 조금 앞으로 나서서 긴 꼬리가 화면 안에 머물게 한다.
    const step = Math.min(1, Math.max(0, (frame.get() - 6) / 7));
    const startX = current.startX - step * 21;
    return (
      'translateY(calc(var(--perch) + 1px - ' +
      origin +
      'px)) ' +
      flightTransform({ ...current, startX }, time.get(), 0)
    );
  });
  // 랜딩은 화면 밖에서 출발한다. 여기서는 발을 뗄 때까지 수평을 유지한다.
  const crouch = useTransform(frame, [1, 10, 13, 14], [42, 42, 24, 0]);
  const keys = useTransform(frame, [44, 48], [0, 1]);
  const visibility = useTransform(() => (flight.get() ? 'visible' : 'hidden'));
  return (
    <span ref={trackRef} aria-hidden="true" className={styles.catTrack}>
      <motion.svg
        className={styles.jump}
        viewBox="0 0 106 106"
        width="106"
        height="106"
        style={{ transform, visibility }}
        data-typing={typing}
      >
        <motion.g
          style={{
            rotate: crouch,
            originX: '45px',
            originY: '106px',
            transformBox: 'view-box',
          }}
        >
          <g className={styles.breath}>
            <JumpCat
              frame={frame}
              flight={flight}
              fromLoaf
              face={(eyes) => (
                <g className={styles.loafHead}>
                  <Headphones eyes={eyes} />
                </g>
              )}
            />
          </g>
          <motion.g style={{ opacity: keys }}>
            <g className={styles.keyboard}>
              <path d="M-10 98L-4 79H93L100 98V106H-10Z" fill="#34412f" />
              <path d="M-10 98L-4 79H93L100 98Z" fill="#728565" />
              {[83, 89, 95].map((y) => (
                <path
                  key={y}
                  d={'M0 ' + y + 'H90'}
                  stroke="#303d2c"
                  strokeWidth="4"
                  strokeDasharray="7 2"
                />
              ))}
              <path
                className={styles.leftPaw}
                d="M13 86Q11 69 29 72Q43 73 39 86Q35 94 28 91Q16 96 13 86Z"
              />
              <path
                className={styles.rightPaw}
                d="M55 86Q53 69 71 72Q85 73 81 86Q77 94 70 91Q58 96 55 86Z"
              />
            </g>
          </motion.g>
        </motion.g>
      </motion.svg>
    </span>
  );
}
