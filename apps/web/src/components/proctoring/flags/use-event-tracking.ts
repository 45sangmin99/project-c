import type { ComputerChannel } from '@project-c/contracts';
import { useEffect } from 'react';
import { isFullscreen } from '../fullscreen';
import { hasSecondMonitor } from '../media-connection';
import { trackEvents } from '../proctoring-session';

/** iframe 안으로 초점이 옮겨 가면 그 뒤의 초점 이벤트가 이 페이지로 오지 않아 직접 확인한다. */
const CHECK_MS = 500;

/** 녹화하는 동안 창의 초점, 모니터, 전체 화면을 지켜본다. */
export function useEventTracking(
  isActive: boolean,
  streams: Readonly<Record<ComputerChannel, MediaStream | null>>,
): void {
  // 연결이 끊기거나 이어진 순간에도 바로 확인한다.
  useEffect(() => {
    if (!isActive) {
      return;
    }
    function check(): void {
      trackEvents({
        // 페이지 안의 iframe에 초점이 있어도 true다.
        isFocused: document.hasFocus(),
        hasExtraMonitor: hasSecondMonitor(),
        isFullscreen: isFullscreen(),
      });
    }
    check();
    const timer = setInterval(check, CHECK_MS);
    addEventListener('focus', check);
    addEventListener('blur', check);
    document.addEventListener('visibilitychange', check);
    document.addEventListener('fullscreenchange', check);
    return () => {
      clearInterval(timer);
      removeEventListener('focus', check);
      removeEventListener('blur', check);
      document.removeEventListener('visibilitychange', check);
      document.removeEventListener('fullscreenchange', check);
    };
  }, [isActive, streams]);
}
