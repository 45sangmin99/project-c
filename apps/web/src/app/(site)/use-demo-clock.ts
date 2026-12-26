'use client';

import { useEffect, useRef, useState } from 'react';

// 화면에 보이는 동안만 0.1초 단위로 시연을 진행한다.
export function useDemoClock(
  duration: number,
  mode: 'steps' | 'loop' = 'steps',
) {
  const ref = useRef<HTMLElement>(null);
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(mode === 'loop');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function syncMotion() {
      if (mode === 'steps') setPlaying(!motion.matches);
    }
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
    });
    syncMotion();
    observer.observe(element);
    motion.addEventListener('change', syncMotion);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', syncMotion);
    };
  }, [mode]);

  useEffect(() => {
    if (!playing || !visible) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setTick((t) => (t + 1) % duration);
    }, 100);
    return () => window.clearInterval(id);
  }, [duration, playing, visible]);

  function select(next: number) {
    if (mode === 'steps') setPlaying(false);
    setTick(next);
  }

  return { ref, tick, playing, select, toggle: () => setPlaying((p) => !p) };
}
