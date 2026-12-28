import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  animate,
  useMotionValue,
  useMotionValueEvent,
  type MotionValue,
} from 'motion/react';
import {
  RESULT_AT,
  STEPS,
  exampleFrame,
  rewindDuration,
  seekStep,
  type ExampleFrame,
} from './example';

function play(clock: MotionValue<number>) {
  animate(clock, RESULT_AT, {
    duration: RESULT_AT - clock.get(),
    ease: 'linear',
  });
}

interface PlaybackOptions {
  readonly reduced: boolean;
  readonly onFinish: (completed: boolean) => void;
}

interface Playback {
  readonly clock: MotionValue<number>;
  readonly step: ExampleFrame['step'];
  readonly result: boolean;
  readonly paused: boolean;
  readonly rewinding: boolean;
  readonly toggle: () => void;
  readonly returnToWork: () => void;
}

export function usePlayback({ reduced, onFinish }: PlaybackOptions): Playback {
  const clock = useMotionValue(0);
  const [step, setStep] = useState<ExampleFrame['step']>(STEPS[0]);
  const [paused, setPaused] = useState(false);
  const [rewinding, setRewinding] = useState(false);
  const finishRef = useRef(onFinish);
  useLayoutEffect(() => {
    finishRef.current = onFinish;
  }, [onFinish]);
  useMotionValueEvent(clock, 'change', (time) => {
    setStep(exampleFrame(time).step);
  });

  useEffect(() => {
    play(clock);
    return () => clock.stop();
  }, [clock]);

  const toggle = useCallback(() => {
    if (rewinding || clock.get() >= RESULT_AT) {
      return;
    }
    if (paused) {
      play(clock);
    } else {
      clock.stop();
    }
    setPaused(!paused);
  }, [clock, paused, rewinding]);

  const seek = useCallback(
    (direction: -1 | 1) => {
      if (rewinding) {
        return;
      }
      const time = clock.get();
      const stopped = paused || time >= RESULT_AT;
      const next = seekStep({ time, direction, paused: stopped });
      if (next === time) {
        return;
      }
      clock.stop();
      clock.set(next);
      if (stopped || next === RESULT_AT) {
        setPaused(true);
      } else {
        play(clock);
      }
    },
    [clock, paused, rewinding],
  );

  const returnToWork = useCallback(() => {
    if (rewinding) {
      return;
    }
    clock.stop();
    const from = clock.get();
    const finish = () => finishRef.current(exampleFrame(from).result);
    const duration = rewindDuration(from, reduced);
    if (!duration) {
      finish();
      return;
    }
    setRewinding(true);
    animate(clock, 0, { duration, ease: 'linear', onComplete: finish });
  }, [clock, reduced, rewinding]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) {
        return;
      }
      switch (event.key) {
        case 'Escape':
          returnToWork();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
          seek(event.key === 'ArrowLeft' ? -1 : 1);
          break;
        case ' ':
          if (clock.get() === RESULT_AT) {
            return;
          }
          if (!event.repeat) {
            toggle();
          }
          break;
        default:
          return;
      }
      event.preventDefault();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [clock, returnToWork, seek, toggle]);

  return {
    clock,
    step,
    result: step.at === RESULT_AT,
    paused,
    rewinding,
    toggle,
    returnToWork,
  };
}
