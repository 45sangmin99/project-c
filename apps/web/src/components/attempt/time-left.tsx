'use client';

import { IconAlertTriangle, IconStopwatch } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from '../ui/icon';
import styles from './time-left.module.css';

const SOON_SECONDS = 10 * 60;
const LAST_SECONDS = 60;

interface TimeLeftProps {
  /** 서버가 잰 남은 시간. 값이 바뀌면 그 값부터 다시 센다. */
  readonly seconds: number;
}

function formatClock(seconds: number): string {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

/** 매초 바뀌는 숫자 대신 10분과 1분이 남았을 때만 화면 읽기 프로그램에 알린다. */
function describeTimeLeft(seconds: number): string {
  if (seconds <= LAST_SECONDS) {
    return '1분 남았습니다.';
  }
  return seconds <= SOON_SECONDS ? '10분 남았습니다.' : '';
}

export function TimeLeft({ seconds }: TimeLeftProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    // 탭이 뒤에 있으면 타이머가 늦어지므로 시작한 시각과의 차이로 계산한다.
    const startedAt = Date.now();
    function updateElapsed(): void {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }

    updateElapsed();
    const timer = setInterval(updateElapsed, 1000);
    return () => clearInterval(timer);
  }, [seconds]);

  const remaining = Math.max(0, seconds - elapsed);
  const isSoon = remaining <= SOON_SECONDS;
  return (
    <span className={joinClassNames(styles.time, isSoon && styles.soon)}>
      <Icon icon={isSoon ? IconAlertTriangle : IconStopwatch} size={17} />
      남은 시간 <strong>{formatClock(remaining)}</strong>
      <span className="visually-hidden" role="status">
        {describeTimeLeft(remaining)}
      </span>
    </span>
  );
}
