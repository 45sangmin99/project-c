'use client';

import {
  IconChevronLeft,
  IconChevronRight,
  IconPlayerPause,
  IconPlayerPlay,
} from '@tabler/icons-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './job-carousel.module.css';

type Slide = {
  readonly label: string;
  readonly guide: ReactNode;
  readonly content: ReactNode;
};

export function JobCarousel({ slides }: { readonly slides: readonly Slide[] }) {
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(true);
  const [focused, setFocused] = useState(false);
  const [offset, setOffset] = useState(0);
  const [reading, setReading] = useState(false);
  const drag = useRef<{ id: number; start: number } | null>(null);
  const count = slides.length;
  const active = ((position % count) + count) % count;

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPaused(motion.matches);
    sync();
    motion.addEventListener('change', sync);
    return () => motion.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (paused || focused || count < 2) return;
    const stopOnScroll = () => {
      if (window.scrollY > 48) setPaused(true);
    };
    window.addEventListener('scroll', stopOnScroll, { passive: true });
    const timer = window.setInterval(() => {
      if (!document.hidden && !drag.current && !reading)
        setPosition((index) => index + 1);
    }, 5500);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('scroll', stopOnScroll);
    };
  }, [paused, focused, count, reading]);

  function move(step: number) {
    setPaused(true);
    setPosition((index) => index + step);
  }
  function resetDrag() {
    drag.current = null;
    setOffset(0);
  }
  if (count < 2)
    return (
      <>
        {slides[0]?.content}
        {slides[0]?.guide}
      </>
    );
  return (
    <div className={styles.featured}>
      <section
        className={styles.carousel}
        aria-label="추천 채용공고"
        aria-roledescription="캐러셀"
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            event.currentTarget
              .querySelector('button')
              ?.focus({ preventScroll: true });
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}
      >
        <div
          className={styles.track}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onPointerDown={(event) => {
            if (
              !event.isPrimary ||
              event.button !== 0 ||
              (event.target instanceof Element &&
                event.target.closest('a,button'))
            )
              return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, start: event.clientX };
          }}
          onPointerMove={(event) => {
            if (drag.current?.id !== event.pointerId) return;
            const limit = event.currentTarget.clientWidth * 0.65;
            setOffset(
              Math.max(
                -limit,
                Math.min(limit, event.clientX - drag.current.start),
              ),
            );
          }}
          onPointerUp={(event) => {
            if (drag.current?.id !== event.pointerId) return;
            const distance = event.clientX - drag.current.start;
            const bounds = event.currentTarget
              .querySelector(':scope > :not([inert])')
              ?.getBoundingClientRect();
            if (!bounds) return resetDrag();
            if (Math.abs(distance) > Math.min(55, bounds.width * 0.12))
              move(distance < 0 ? 1 : -1);
            else if (Math.abs(distance) < 6 && event.clientX < bounds.left)
              move(-1);
            else if (Math.abs(distance) < 6 && event.clientX > bounds.right)
              move(1);
            resetDrag();
          }}
          onLostPointerCapture={resetDrag}
          onPointerCancel={resetDrag}
          data-dragging={offset !== 0}
        >
          {/* 양쪽에 한 장씩 더 두어 마지막 공고에서도 같은 방향으로 이동한다. */}
          {[-2, -1, 0, 1, 2].map((step) => {
            const slide = slides[(active + step + count) % count];
            return (
              <div
                key={position + step}
                className={styles.slide}
                inert={step !== 0}
                style={{
                  transform:
                    'translateX(calc(' +
                    step +
                    ' * (100% + var(--gap)) + ' +
                    offset +
                    'px))',
                }}
              >
                {slide.content}
              </div>
            );
          })}
        </div>
        <button
          className={styles.previous}
          type="button"
          onClick={() => move(-1)}
          aria-label="이전 채용공고"
        >
          <IconChevronLeft />
        </button>
        <button
          className={styles.next}
          type="button"
          onClick={() => move(1)}
          aria-label="다음 채용공고"
        >
          <IconChevronRight />
        </button>
        <div className={styles.controls}>
          <span aria-live={paused ? 'polite' : 'off'} aria-atomic="true">
            <span className="visually-hidden">{slides[active].label}</span>
            {active + 1} <span className={styles.total}>/ {count}</span>
          </span>
          <button
            type="button"
            aria-label={paused ? '배너 자동 재생' : '배너 일시정지'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? (
              <IconPlayerPlay size={15} />
            ) : (
              <IconPlayerPause size={15} />
            )}
          </button>
        </div>
      </section>
      <div
        onPointerEnter={() => setReading(true)}
        onPointerLeave={() => setReading(false)}
        onPointerDown={() => setPaused(true)}
        onFocus={() => setPaused(true)}
      >
        {slides[active].guide}
      </div>
    </div>
  );
}
