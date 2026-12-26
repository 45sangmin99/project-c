import { useCallback, useEffect, useRef, useState } from 'react';

interface Countdown {
  /** 세고 있지 않으면 null이다. */
  readonly leftSeconds: number | null;
  /** 이미 세고 있으면 처음부터 다시 센다. */
  readonly start: (seconds: number) => void;
  readonly cancel: () => void;
}

/** 다 세면 onDone을 한 번 부른다. */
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
      setLeftSeconds(left);
      timerRef.current = setInterval(() => {
        left -= 1;
        if (left > 0) {
          setLeftSeconds(left);
          return;
        }
        cancel();
        onDone().catch(reportError);
      }, 1000);
    },
    [cancel, onDone],
  );
  useEffect(() => () => clearInterval(timerRef.current), []);

  return { leftSeconds, start, cancel };
}
