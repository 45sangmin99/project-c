import { setTimeout as sleep } from 'node:timers/promises';
import type { MonitoredAttempt, MonitoredAttempts } from '@project-c/contracts';
import { sleepUntil } from './plan.ts';

/** 담당자의 현황판이 새로 읽는 간격. apps/web의 attempt-board.tsx와 같다. */
const REFRESH_MS = 10_000;
/** API가 한 번에 받는 수. 더 많으면 지금 화면은 실패하므로 나눠 읽는다고 보고 잰다. */
const MAX_TOKENS = 200;

interface ReviewerOptions {
  readonly apiUrl: string;
  readonly cookie: string;
  readonly inviteTokens: readonly string[];
  readonly startsAt: number;
  readonly signal: AbortSignal;
  readonly onAttempts: (
    attempts: readonly MonitoredAttempt[],
    seenAt: number,
  ) => void;
  /** 현황판을 한 번 다 읽는 데 걸린 시간 */
  readonly onRead: (elapsedMs: number) => void;
  readonly onFailure: (reason: string) => void;
}

/** 지금의 현황판처럼 모두를 읽고, 다 읽은 다음 10초를 쉰다. */
export async function pollBoard(options: ReviewerOptions): Promise<void> {
  await sleepUntil(options.startsAt);
  while (!options.signal.aborted) {
    const startedAt = performance.now();
    try {
      const attempts = await readBoard(options);
      options.onAttempts(attempts, Date.now());
      options.onRead(performance.now() - startedAt);
    } catch (error) {
      if (!options.signal.aborted) {
        options.onFailure(error instanceof Error ? error.message : 'unknown');
      }
    }
    await sleep(REFRESH_MS, undefined, { signal: options.signal }).catch(
      () => undefined,
    );
  }
}

async function readBoard({
  apiUrl,
  cookie,
  inviteTokens,
  signal,
}: ReviewerOptions): Promise<MonitoredAttempt[]> {
  const attempts: MonitoredAttempt[] = [];
  for (let start = 0; start < inviteTokens.length; start += MAX_TOKENS) {
    const response = await fetch(`${apiUrl}/api/proctoring/monitor`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        inviteTokens: inviteTokens.slice(start, start + MAX_TOKENS),
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (!response.ok) {
      throw new Error(`현황 ${response.status}`);
    }
    // 화면에 그릴 때가 아니라 다 읽은 때를 잰다.
    const page = (await response.json()) as MonitoredAttempts;
    attempts.push(...page.attempts);
  }
  return attempts;
}
