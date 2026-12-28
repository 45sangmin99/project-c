import {
  MONITOR_ALIVE_MS,
  type MonitorMessage,
  monitorMessageSchema,
} from '@project-c/contracts';
import { openMonitorStream, RequestError } from '../proctoring-api';

const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 10_000;
/** 바뀐 것이 없어도 소식이 온다. 이만큼 오지 않으면 연결이 끊긴 것으로 본다. */
const MAX_SILENCE_MS = MONITOR_ALIVE_MS * 3;

interface Handlers {
  readonly onMessage: (message: MonitorMessage) => void;
  /** 끊겼을 때 부른다. 저절로 다시 연결하고, 연결되면 전체를 새로 받는다. */
  readonly onDisconnected: () => void;
}

/** 응시자들의 현황을 이어서 받는다. 그만 받을 때 부를 함수를 돌려준다. */
export function watchAttempts(
  inviteTokens: readonly string[],
  { onMessage, onDisconnected }: Handlers,
): () => void {
  const stopping = new AbortController();

  async function run(): Promise<void> {
    let retryMs = MIN_RETRY_MS;
    while (!stopping.signal.aborted) {
      try {
        await receive(inviteTokens, stopping.signal, (message) => {
          retryMs = MIN_RETRY_MS;
          onMessage(message);
        });
      } catch (error) {
        if (error instanceof RequestError && error.status === 401) {
          // ReviewerGate가 다시 로그인하게 하고, 로그인하면 이 화면을 새로 연다.
          return;
        }
      }
      if (stopping.signal.aborted) {
        return;
      }
      onDisconnected();
      // 서버가 다시 켜졌을 때 모두 한꺼번에 연결하지 않게 한다.
      await wait(retryMs * (0.5 + Math.random() / 2), stopping.signal);
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
    }
  }

  run().catch(reportError);
  return () => stopping.abort();
}

/** 연결이 끝나거나 소식이 끊길 때까지 받는다. */
async function receive(
  inviteTokens: readonly string[],
  signal: AbortSignal,
  onMessage: (message: MonitorMessage) => void,
): Promise<void> {
  const silence = new AbortController();
  let timer = setTimeout(() => silence.abort(), MAX_SILENCE_MS);
  try {
    const stream = await openMonitorStream(
      inviteTokens,
      AbortSignal.any([signal, silence.signal]),
    );
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), MAX_SILENCE_MS);
      const { messages, rest: next } = parseMessages(rest + value);
      rest = next;
      messages.forEach(onMessage);
    }
  } finally {
    clearTimeout(timer);
  }
}

/** 다 받지 못한 끝부분은 rest로 돌려주어 다음에 이어 붙인다. */
export function parseMessages(text: string): {
  readonly messages: readonly MonitorMessage[];
  readonly rest: string;
} {
  const parts = text.split('\n\n');
  const rest = parts.pop() ?? '';
  return {
    messages: parts
      .filter((part) => part.startsWith('data: '))
      .map((part) =>
        monitorMessageSchema.parse(JSON.parse(part.slice('data: '.length))),
      ),
    rest,
  };
}

function wait(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, delayMs);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
