'use client';

import { useEffect, useState } from 'react';
import { useDeadline } from './deadline';
import { formatPosition } from './playback';

/** 작업 화면을 가린 동안에도 흐르는 제한 시간. 시간을 재기 전이면 흐른다고만 알린다. */
export function CoverClock() {
  const deadline = useDeadline();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="mt-5 border-y border-line py-4">
      {deadline !== null && (
        <p className="flex items-baseline justify-between gap-4 text-ink">
          <span className="font-semibold">남은 시간</span>
          <strong className="text-[2rem] leading-[1.3] font-[740] tracking-[-0.03em] tabular-nums">
            {formatPosition(Math.max(0, deadline - now))}
          </strong>
        </p>
      )}
      <p className="text-chat">화면이 가려진 동안에도 시간은 계속 흐릅니다.</p>
    </div>
  );
}
