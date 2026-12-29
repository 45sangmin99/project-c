import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { koreanDate, recordVisit, type AttendanceLog } from './attendance';

type Snapshot =
  | { today: string; log: AttendanceLog }
  | 'guest'
  | 'unavailable'
  | 'auth-error'
  | null;

const recordsSchema = z.record(z.iso.date(), z.number().nonnegative());
let snapshot: Snapshot = null;
const listeners = new Set<() => void>();

function publish(next: Snapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAttendance(): Snapshot {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => null,
  );
}

/** 로그인 확인이 끝난 활성 창에서만 기록한다. 탭을 떠날 때 마지막 구간도 저장한다. */
export function trackAttendance(userId: string | null | undefined): () => void {
  if (!userId) {
    publish(userId === undefined ? 'auth-error' : 'guest');
    return () => publish(null);
  }

  const key = 'sphinx.attendance.v1.' + userId;
  let start = Date.now();
  let running = false;
  function save(readOnly = false): void {
    if (!running && !readOnly) return;
    const now = Date.now();
    // 절전 모드에서 돌아오거나 시스템 시간이 바뀐 경우 긴 공백은 합산하지 않는다.
    const from = now < start || now - start > 30_000 ? now : start;
    start = now;
    try {
      const raw = localStorage.getItem(key);
      const history = raw ? recordsSchema.parse(JSON.parse(raw)) : {};
      const log = readOnly ? history : recordVisit(history, from, now);
      if (!readOnly) localStorage.setItem(key, JSON.stringify(log));
      publish({ today: koreanDate(new Date(now)), log });
    } catch {
      publish('unavailable');
    }
  }
  function stop(): void {
    save();
    running = false;
  }
  function checkVisibility(): void {
    if (document.hidden) stop();
  }
  running = !document.hidden && document.hasFocus();
  save(!running);
  const timer = window.setInterval(save, 10_000);
  window.addEventListener('blur', stop);
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', checkVisibility);
  return () => {
    stop();
    window.clearInterval(timer);
    window.removeEventListener('blur', stop);
    window.removeEventListener('pagehide', stop);
    document.removeEventListener('visibilitychange', checkVisibility);
    publish(null);
  };
}
