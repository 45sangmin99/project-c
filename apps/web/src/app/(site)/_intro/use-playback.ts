import { useEffect, useState } from 'react';
import { animate, useMotionValue, useMotionValueEvent } from 'motion/react';
import {
  RESULT_AT,
  STEPS,
  exampleFrame,
  seekStep,
  type ExampleFrame,
} from './example';

// 장면과 카메라는 하나의 시계를 사용한다. 일시정지 후에도 같은 배속을 유지한다.
const PLAYBACK_RATE = 1.7;

export function usePlayback(onFinish: () => void) {
  const clock = useMotionValue(0);
  const [step, setStep] = useState<ExampleFrame['step']>(STEPS[0]);
  const [paused, setPaused] = useState(false);
  const result = step.at === RESULT_AT;
  useMotionValueEvent(clock, 'change', (time) =>
    setStep(exampleFrame(time).step),
  );

  useEffect(() => {
    if (result) {
      const timer = window.setTimeout(onFinish, 600);
      return () => window.clearTimeout(timer);
    }

    function play() {
      animate(clock, RESULT_AT, {
        duration: (RESULT_AT - clock.get()) / PLAYBACK_RATE,
        ease: 'linear',
      });
    }
    if (!paused) play();
    function handleKey(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing)
        return;
      if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (!event.repeat) setPaused((value) => !value);
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const time = clock.get();
        const next = seekStep({
          time,
          direction: event.key === 'ArrowLeft' ? -1 : 1,
          paused,
        });
        if (time === next) return;
        clock.stop();
        clock.set(next);
        if (!paused && next < RESULT_AT) play();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => {
      clock.stop();
      window.removeEventListener('keydown', handleKey);
    };
  }, [clock, paused, result, onFinish]);
  return {
    clock,
    step,
    result,
    paused,
    toggle: () => setPaused((value) => !value),
  };
}
