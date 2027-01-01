import type { z } from 'zod';

interface EventSourceOptions<Message> {
  readonly open: (
    signal: AbortSignal,
  ) => Promise<ReadableStream<Uint8Array<ArrayBuffer>>>;
  readonly schema: z.ZodType<Message>;
  /** 이만큼 소식이 없으면 연결이 끊긴 것으로 본다. */
  readonly maxSilenceMs: number;
  readonly signal: AbortSignal;
  readonly onMessage: (message: Message) => void;
}

/** 서버가 이어서 보내는 소식을, 연결이 끝나거나 소식이 끊길 때까지 받는다. */
export async function receiveEvents<Message>({
  open,
  schema,
  maxSilenceMs,
  signal,
  onMessage,
}: EventSourceOptions<Message>): Promise<void> {
  const silence = new AbortController();
  let timer = setTimeout(() => silence.abort(), maxSilenceMs);
  try {
    const stream = await open(AbortSignal.any([signal, silence.signal]));
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), maxSilenceMs);
      const { messages, rest: next } = parseEvents(rest + value, schema);
      rest = next;
      messages.forEach(onMessage);
    }
  } finally {
    clearTimeout(timer);
  }
}

/** 다 받지 못한 끝부분은 rest로 돌려주어 다음에 이어 붙인다. */
export function parseEvents<Message>(
  text: string,
  schema: z.ZodType<Message>,
): { readonly messages: readonly Message[]; readonly rest: string } {
  const parts = text.split('\n\n');
  const rest = parts.pop() ?? '';
  return {
    messages: parts
      .filter((part) => part.startsWith('data: '))
      .map((part) => schema.parse(JSON.parse(part.slice('data: '.length)))),
    rest,
  };
}

/** 그만두면 남은 시간을 기다리지 않는다. */
export function waitUnlessStopped(
  delayMs: number,
  signal: AbortSignal,
): Promise<void> {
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
