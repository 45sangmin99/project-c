import { useEffect, useState } from 'react';
import { z } from 'zod';
import { trackAttendance } from './attendance-store';

const statusSchema = z.object({
  isEnabled: z.boolean(),
  user: z.object({ id: z.string(), name: z.string() }).nullable(),
  isAdmin: z.boolean(),
  isGuest: z.boolean().optional(),
});
type AccountStatus = z.infer<typeof statusSchema> | null | 'unavailable';

/** 탭으로 돌아올 때 계정을 다시 확인한 다음 해당 계정의 기록을 이어 쓴다. */
export function useAccountStatus(isPersonal: boolean): AccountStatus {
  const [status, setStatus] = useState<AccountStatus>(null);
  useEffect(() => {
    let controller: AbortController | undefined;
    let stop: (() => void) | undefined;
    async function refresh(): Promise<void> {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch('/api/auth/status', {
          cache: 'no-store',
          signal: request.signal,
        });
        if (!response.ok) throw new Error('계정 확인 실패');
        const next = statusSchema.parse(await response.json());
        if (request.signal.aborted) return;
        setStatus(next);
        if (isPersonal) {
          stop?.();
          stop = trackAttendance(
            next.isGuest
              ? undefined
              : next.isEnabled
                ? (next.user?.id ?? null)
                : null,
          );
        }
      } catch {
        if (!request.signal.aborted) {
          setStatus('unavailable');
          stop?.();
          if (isPersonal) stop = trackAttendance(undefined);
        }
      }
    }
    function checkStatus(): void {
      if (document.hidden) return;
      void refresh();
    }
    checkStatus();
    window.addEventListener('focus', checkStatus);
    window.addEventListener('pageshow', checkStatus);
    document.addEventListener('visibilitychange', checkStatus);
    return () => {
      controller?.abort();
      stop?.();
      window.removeEventListener('focus', checkStatus);
      window.removeEventListener('pageshow', checkStatus);
      document.removeEventListener('visibilitychange', checkStatus);
    };
  }, [isPersonal]);
  return status;
}
