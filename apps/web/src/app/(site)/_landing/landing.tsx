'use client';

import { IconArrowDown, IconArrowRight } from '@tabler/icons-react';
import {
  MotionConfig,
  motion,
  useMotionValue,
  useTransform,
} from 'motion/react';
import Link from 'next/link';
import { useRef, useSyncExternalStore } from 'react';
import { JumpCat } from './jump-cat';
import { SpinxDisplay } from '@/app/(focus)/prototype/yeoul/spinx-display';
import {
  LANDING,
  SCREEN,
  WEBCAM,
} from '@/app/(focus)/prototype/yeoul/spinx-scene';
import type { Wallpaper } from '@/components/solver/mac-desktop/wallpaper';
import { Icon } from '@/components/ui/icon';
import { Slack, Orca } from './workspace';
import { Assessment } from './assessment';
import { MONITOR_HANDOFF, monitorPress } from './journey';
import { Traveler } from './traveler';
import { useArrival, usePlayback } from './use-arrival';

const REDUCED = '(prefers-reduced-motion: reduce)';
function subscribe(onChange: () => void) {
  const media = window.matchMedia(REDUCED);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

interface LandingProps {
  readonly wallpaper: Wallpaper;
}

export function Landing({ wallpaper }: LandingProps) {
  const reduced = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
  const stageRef = useRef<HTMLElement>(null);
  const playback = usePlayback(reduced);
  const monitor = useArrival(playback, 'webcam');
  const slack = useArrival(playback, 'slack');
  const orca = useArrival(playback, 'orca');
  const chart = useArrival(playback, 'chart');
  const blur = useMotionValue(0);
  const seatedFrame = useMotionValue(48);
  const clock = useTransform(() => LANDING + monitor.content.get());
  const resting = useTransform(monitor.time, MONITOR_HANDOFF, [0, 1]);
  const message = useTransform(slack.content, [-0.48, -0.19], [0, 1]);
  const prompt = useTransform(orca.content, [-0.48, -0.19], [0, 1]);
  const scores = useTransform(chart.content, [-0.48, -0.19], [0, 1]);
  const headline = useTransform(monitor.content, [0.1, 0.45], [0, 1]);
  const returnClearance = useTransform(
    monitor.time,
    [-0.82, -0.52, 0.09, 0.42],
    [1, 0, 0, 1],
  );
  const titleOpacity = useTransform(
    () => headline.get() * returnClearance.get(),
  );
  const brightness = useTransform(clock, [LANDING, LANDING + 0.36], [0, 1]);
  const scaleY = useTransform(() => 1 - monitorPress(monitor.time.get()));

  return (
    <MotionConfig reducedMotion="user">
      <main ref={stageRef} className="relative isolate bg-surface text-ink">
        <section className="container flex min-h-[calc(100svh-var(--header))] flex-col items-center justify-evenly gap-5 pt-9 pb-5 max-md:min-h-[calc(100svh-var(--header)-var(--space-44))]">
          <motion.h1
            style={{ opacity: titleOpacity }}
            className="text-center text-display leading-[1.1] font-bold tracking-[-0.048em] text-[#141416]"
          >
            AI, 얼마나 잘 쓰시나요?
          </motion.h1>
          <div className="relative mt-16 aspect-[306/263] w-[min(94%,calc(100svh*0.63))] max-w-form">
            <div data-landing="webcam" className="absolute top-[-1%] w-full">
              <motion.svg
                style={{ opacity: resting }}
                aria-hidden="true"
                viewBox="0 0 106 106"
                className="absolute bottom-0 left-1/2 size-avatar-profile -translate-x-[42.45%] overflow-visible md:size-[calc(var(--space-48)*1.45)]"
              >
                <JumpCat frame={seatedFrame} />
              </motion.svg>
            </div>
            <motion.div
              className="absolute w-full origin-bottom"
              style={{
                scaleY,
                aspectRatio: SCREEN.width / SCREEN.height,
                top: `${((SCREEN.y - WEBCAM.y) / 263) * 100}%`,
              }}
            >
              <SpinxDisplay time={clock} blur={blur} lightColor="#57ff8b" />
              <motion.div
                className="absolute inset-0 grid place-items-center bg-cover bg-center"
                style={{
                  opacity: brightness,
                  backgroundImage: `url(${wallpaper.src})`,
                }}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 500 160"
                  className="w-2/5 fill-on-fill drop-shadow-[0_3px_10px_#0b144733]"
                >
                  <text
                    x="250"
                    y="119"
                    fontFamily="Georgia, 'Times New Roman', serif"
                    fontSize="144"
                    fontWeight="700"
                    letterSpacing="-7"
                    textAnchor="middle"
                  >
                    Sphinx
                  </text>
                </svg>
              </motion.div>
            </motion.div>
          </div>
          <a
            className="relative z-10 grid size-11 place-items-center rounded-round border border-line text-muted transition-colors hover:bg-soft hover:text-ink active:bg-track"
            href="#request"
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                event.preventDefault();
                document.getElementById('request')?.scrollIntoView({
                  behavior: reduced ? 'instant' : 'smooth',
                  block: 'center',
                });
              }
            }}
            aria-label="업무 요청 보기"
          >
            <Icon icon={IconArrowDown} size={20} />
          </a>
        </section>
        <div className="container">
          <section
            id="request"
            className="grid min-h-[calc(100svh*0.76)] items-center gap-y-10 py-20 md:grid-cols-[55%_45%] max-md:content-center"
          >
            <motion.h2
              style={{ opacity: message }}
              className="text-center text-feature leading-tight font-bold tracking-[-0.045em] text-[#141416] md:col-start-2 md:row-start-1"
            >
              실무 과제가 도착합니다.
            </motion.h2>
            <Slack {...slack} />
          </section>
          <section className="grid min-h-[calc(100svh*0.76)] items-center gap-y-10 py-20 md:grid-cols-[45%_55%] max-md:content-center">
            <motion.h2
              style={{ opacity: prompt }}
              className="text-center text-feature leading-tight font-bold tracking-[-0.045em] text-[#141416]"
            >
              AI와 함께 해결하세요.
            </motion.h2>
            <Orca {...orca} />
          </section>
          <section className="grid min-h-[calc(100svh*0.76)] items-center gap-y-10 py-20 md:grid-cols-[55%_45%] max-md:content-center">
            <motion.h2
              style={{ opacity: scores }}
              className="text-center text-feature leading-tight font-bold tracking-[-0.045em] text-[#141416] md:col-start-2 md:row-start-1"
            >
              여섯 가지 역량을 한눈에.
            </motion.h2>
            <Assessment {...chart} />
          </section>
        </div>
        <div className="grid min-h-[calc(100svh*0.32)] justify-items-center pt-10 pb-28 content-start">
          <Link
            href="/problems"
            className="group title-part inline-flex min-h-15 items-center gap-4 rounded-window bg-ink px-8 text-on-fill hover:bg-blue-hover motion-safe:transition-transform motion-safe:active:scale-[0.97]"
          >
            문제 풀러가기{' '}
            <Icon
              icon={IconArrowRight}
              className="motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
              size={20}
            />
          </Link>
        </div>
        {!reduced && <Traveler stageRef={stageRef} {...playback} />}
      </main>
    </MotionConfig>
  );
}
