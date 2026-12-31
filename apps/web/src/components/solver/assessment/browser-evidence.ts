import type { BrowserActions, WorkspaceAction } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { api } from '../practice/api';

const accepted = z.object({ ok: z.literal(true) });

// 메모리에만 보관하고 재전송 때 묶음 ID를 유지한다. 한 번에 한 요청만 보낸다.
export function actionQueue(send: (batch: BrowserActions) => Promise<unknown>) {
  let pending: WorkspaceAction[] = [];
  let active: BrowserActions | undefined;
  let sending: Promise<void> | undefined;
  async function drain(): Promise<void> {
    while (active || pending.length) {
      active ??= { id: crypto.randomUUID(), actions: pending.splice(0, 64) };
      await send(active);
      active = undefined;
    }
  }
  function flush(): Promise<void> {
    sending ??= drain().finally(() => {
      sending = undefined;
    });
    return sending;
  }
  function add(action: WorkspaceAction): void {
    pending.push(action);
  }
  return { add, flush };
}

export function useBrowserEvidence(attemptId: string, enabled: boolean) {
  const [queue] = useState(() =>
    actionQueue((batch) =>
      api(
        '/' + attemptId + '/actions',
        accepted,
        batch,
        undefined,
        AbortSignal.timeout(5000),
      ),
    ),
  );
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const flush = () => {
      void queue.flush().then(
        () => setPending(false),
        () => setPending(true),
      );
    };
    const blur = () => queue.add({ action: 'focus.lost' });
    const focus = () => queue.add({ action: 'focus.returned' });
    const screen = () => {
      if (!document.fullscreenElement) queue.add({ action: 'fullscreen.exit' });
    };
    const hidden = () => {
      if (document.hidden) {
        queue.add({ action: 'tab.hidden' });
        flush();
      }
    };
    const timer = setInterval(flush, 1500);
    window.addEventListener('focus', focus);
    window.addEventListener('blur', blur);
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', hidden);
    document.addEventListener('fullscreenchange', screen);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', blur);
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', hidden);
      document.removeEventListener('fullscreenchange', screen);
      void queue.flush().catch(() => undefined);
    };
  }, [queue, enabled]);
  return {
    pending,
    flush: queue.flush,
    report: enabled ? queue.add : undefined,
  };
}
