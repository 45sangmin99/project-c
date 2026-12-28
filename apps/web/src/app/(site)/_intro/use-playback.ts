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
const FIRST_REQUEST = 1.25;

export function usePlayback(visible: boolean, reduced: boolean) {
  const clock = useMotionValue(reduced ? STEPS[0].reviewAt : FIRST_REQUEST);
  const [step, setStep] = useState<ExampleFrame['step']>(STEPS[0]);
  const [paused, setPaused] = useState(reduced);
  const result = step.at === RESULT_AT;
  useMotionValueEvent(clock, 'change', (time) =>
    setStep(exampleFrame(time).step),
  );

  useEffect(() => {
    if (!visible || paused) return;
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      clock.stop();
      if (document.hidden) return;
      if (clock.get() >= RESULT_AT) {
        timer = window.setTimeout(() => clock.set(FIRST_REQUEST), 950);
        return;
      }
      animate(clock, RESULT_AT, {
        duration: (RESULT_AT - clock.get()) / PLAYBACK_RATE,
        ease: 'linear',
      });
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(timer);
      clock.stop();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [clock, paused, result, visible]);

  function seek(direction: -1 | 1) {
    const time = clock.get();
    clock.stop();
    setPaused(true);
    clock.set(seekStep({ time, direction, paused: true }));
  }
  return {
    clock,
    step,
    result,
    paused,
    seek,
    toggle: () => setPaused((value) => !value),
  };
}
