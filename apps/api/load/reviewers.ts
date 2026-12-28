import type { MonitoredAttempt, MonitorMessage } from '@project-c/contracts';
import { sleepUntil } from './plan.ts';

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
  /** 현황판을 열고 처음으로 전체를 받을 때까지 걸린 시간 */
  readonly onOpened: (elapsedMs: number) => void;
  readonly onFailure: (reason: string) => void;
}

/** 현황판처럼 한 번 연결해 바뀐 응시자를 이어서 받는다. */
export async function watchBoard({
  apiUrl,
  cookie,
  inviteTokens,
  startsAt,
  signal,
  onAttempts,
  onOpened,
  onFailure,
}: ReviewerOptions): Promise<void> {
  await sleepUntil(startsAt);
  const openedAt = performance.now();
  try {
    const response = await fetch(`${apiUrl}/api/proctoring/monitor/stream`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ inviteTokens }),
      signal,
    });
    if (!response.ok || !response.body) {
      throw new Error(`현황 ${response.status}`);
    }
    let rest = '';
    for await (const chunk of response.body.pipeThrough(
      new TextDecoderStream(),
    )) {
      const parts = (rest + chunk).split('\n\n');
      rest = parts.pop() ?? '';
      for (const part of parts) {
        const message = JSON.parse(
          part.slice('data: '.length),
        ) as MonitorMessage;
        if (message.type === 'snapshot') {
          onOpened(performance.now() - openedAt);
        }
        if (message.type !== 'alive') {
          onAttempts(message.attempts, Date.now());
        }
      }
    }
    onFailure('연결이 끝남');
  } catch (error) {
    if (!signal.aborted) {
      onFailure(error instanceof Error ? error.message : 'unknown');
    }
  }
}
