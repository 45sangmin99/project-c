import { useEffect } from 'react';

const CHECK_MS = 1000;

/** 서버가 물건을 찾았는지, 컴퓨터에서 확인했는지 되풀이해서 묻는다. */
export function usePhotoPolling(
  isActive: boolean,
  refresh: () => Promise<void>,
): void {
  useEffect(() => {
    if (!isActive) {
      return;
    }
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule(): void {
      timer = setTimeout(() => {
        refresh()
          // 네트워크가 끊기면 알 수 없다. 마지막 상태를 두고 다시 묻는다.
          .catch(() => undefined)
          .finally(() => {
            if (isCurrent) {
              schedule();
            }
          });
      }, CHECK_MS);
    }
    schedule();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [isActive, refresh]);
}
