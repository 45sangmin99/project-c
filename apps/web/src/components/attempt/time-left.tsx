'use client';

import { IconAlertTriangle, IconStopwatch } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { setDeadline } from '../proctoring/deadline';
import { Icon } from '../ui/icon';
import styles from './time-left.module.css';

const DEFAULT_SOON_SECONDS = 10 * 60;
const LAST_SECONDS = 60;

interface TimeLeftProps {
  /** 서버가 잰 남은 시간. 값이 바뀌면 그 값부터 다시 센다. */
  readonly seconds: number;
  /** 이만큼 남으면 경고 색으로 바꾼다. */
  readonly soonSeconds?: number;
  /** 시간이 다 되면 한 번 부른다. */
  readonly onEnd?: () => void;
}

function formatClock(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  return (hours > 0 ? [hours, ...parts] : parts)
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

/** 매초 바뀌는 숫자 대신 경고할 때와 1분이 남았을 때만 화면 읽기 프로그램에 알린다. */
function describeTimeLeft(seconds: number, soonSeconds: number): string {
  if (seconds <= LAST_SECONDS) {
    return '1분 남았습니다.';
  }
  return seconds <= soonSeconds
    ? `${Math.floor(soonSeconds / 60)}분 남았습니다.`
    : '';
}

export function TimeLeft({
  seconds,
  soonSeconds = DEFAULT_SOON_SECONDS,
  onEnd,
}: TimeLeftProps) {
  const [elapsed, setElapsed] = useState(0);
  const notifyEnd = useEffectEvent(() => onEnd?.());

  useEffect(() => {
    // 탭이 뒤에 있으면 타이머가 늦어지므로 시작한 시각과의 차이로 계산한다.
    const startedAt = Date.now();
    const timer = setInterval(updateElapsed, 1000);

    function updateElapsed(): void {
      const nextElapsed = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(nextElapsed);
      if (nextElapsed >= seconds) {
        clearInterval(timer);
        notifyEnd();
      }
    }

    updateElapsed();
    setDeadline(startedAt + seconds * 1000);
    return () => {
      clearInterval(timer);
      setDeadline(null);
    };
  }, [seconds]);

  const remaining = Math.max(0, seconds - elapsed);
  const isSoon = remaining <= soonSeconds;
  return (
    <span className={joinClassNames(styles.time, isSoon && styles.soon)}>
      <Icon icon={isSoon ? IconAlertTriangle : IconStopwatch} size={17} />
      남은 시간 <strong>{formatClock(remaining)}</strong>
      <span className="visually-hidden" role="status">
        {describeTimeLeft(remaining, soonSeconds)}
      </span>
    </span>
  );
}
