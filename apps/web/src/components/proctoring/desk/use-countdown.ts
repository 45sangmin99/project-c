import { useCallback, useEffect, useRef, useState } from 'react';
import { playCue } from '../phone/cue-sound';

/** 찍기 전 이만큼부터 소리로도 센다. */
const AUDIBLE_SECONDS = 3;

interface Countdown {
  /** 세고 있지 않으면 null이다. */
  readonly leftSeconds: number | null;
  /** 이미 세고 있으면 처음부터 다시 센다. */
  readonly start: (seconds: number) => void;
  readonly cancel: () => void;
}

/** 다 세면 onDone을 한 번 부른다. 휴대폰에서 떨어져 있어도 알 수 있게 마지막은 소리로도 센다. */
export function useCountdown(onDone: () => Promise<void>): Countdown {
  const [leftSeconds, setLeftSeconds] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);

  const cancel = useCallback(() => {
    clearInterval(timerRef.current);
    setLeftSeconds(null);
  }, []);
  const start = useCallback(
    (seconds: number) => {
      clearInterval(timerRef.current);
      let left = seconds;
      const show = () => {
        setLeftSeconds(left);
        if (left <= AUDIBLE_SECONDS) {
          playCue('tick');
        }
      };
      show();
      timerRef.current = setInterval(() => {
        left -= 1;
        if (left > 0) {
          show();
          return;
        }
        cancel();
        playCue('done');
        onDone().catch(reportError);
      }, 1000);
    },
    [cancel, onDone],
  );
  useEffect(() => () => clearInterval(timerRef.current), []);

  return { leftSeconds, start, cancel };
}
