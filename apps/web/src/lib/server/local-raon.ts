import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { readLimitedText } from './limited-text';

export const RAON_MODEL = 'raon-1-mini';

// 계정이 없는 체험용 호출은 로컬로 한정하고, 로컬 빌드는 명시적으로 켜야 한다.
function isLocalRequest(headers: Headers, enableBuild: boolean) {
  const origin = headers.get('origin');
  const host = headers.get('host');
  const peer = headers.get('x-forwarded-for');
  const enabled =
    process.env.NODE_ENV === 'development' ||
    (process.env.NODE_ENV === 'production' && enableBuild);
  return (
    enabled &&
    host !== null &&
    (peer === null ||
      ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer)) &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) &&
    (origin === 'http://' + host || origin === 'https://' + host)
  );
}

const keySchema = z.string().trim().regex(/^\S+$/);
async function readKey() {
  let key = process.env.RAON_API_KEY;
  if (!key && process.env.NODE_ENV === 'development') {
    // apps/web에서 실행한 next dev 전용이며 빌드에는 루트 .env를 포함하지 않는다.
    const env = await readFile(
      /* turbopackIgnore: true */ '../../.env',
      'utf8',
    );
    key = parseEnv(env).RAON_API_KEY;
  }
  return keySchema.safeParse(key).data;
}

const calls: number[] = [];
function takeSlot() {
  const now = Date.now();
  while (calls.length && calls[0] <= now - 60_000) {
    calls.shift();
  }
  if (calls.length >= 20) {
    return false;
  }
  calls.push(now);
  return true;
}

export async function serveLocalRaon<T>(
  request: Request,
  options: {
    readonly schema: z.ZodType<T>;
    readonly enableBuild: boolean;
    readonly authorizeRemote?: (input: T) => Promise<boolean>;
    readonly timeoutMs: number;
    readonly run: (
      input: T,
      key: string,
      signal: AbortSignal,
    ) => Promise<unknown>;
  },
): Promise<Response> {
  const local = isLocalRequest(request.headers, options.enableBuild);
  if (!local && !options.authorizeRemote) {
    return new Response(null, { status: 403 });
  }
  if (
    request.headers.get('content-type')?.split(';')[0] !== 'application/json'
  ) {
    return new Response(null, { status: 415 });
  }
  const raw = await readLimitedText(request.body, 192 * 1024).catch(() => null);
  if (raw === null) {
    return new Response(null, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const result = options.schema.safeParse(body);
  if (!result.success) {
    return new Response(null, { status: 400 });
  }
  if (!local && !(await options.authorizeRemote?.(result.data))) {
    return new Response(null, { status: 403 });
  }
  const key = await readKey().catch(() => null);
  if (!key) {
    return new Response(null, { status: 503 });
  }
  if (!takeSlot()) {
    return new Response(null, { status: 429 });
  }
  const timeout = AbortSignal.timeout(options.timeoutMs);
  try {
    const output = await options.run(
      result.data,
      key,
      AbortSignal.any([request.signal, timeout]),
    );
    return Response.json(output, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new Response(null, { status: timeout.aborted ? 504 : 502 });
  }
}

const eventSchema = z.object({
  error: z.null().optional(),
  choices: z.array(
    z.object({
      delta: z.object({ content: z.string().nullish() }).nullish(),
      finish_reason: z.literal('stop').nullish(),
    }),
  ),
});

// 전송이 끊기거나 길이 제한에 걸린 응답은 사용자에게 확정본으로 넘기지 않는다.
function parseReply(stream: string, maxLength: number): string {
  let answer = '';
  let completed = false;
  for (const line of stream.split(/\r?\n/)) {
    if (!line.startsWith('data:')) {
      continue;
    }
    const payload = line.slice(5).trim();
    if (payload === '[DONE]') {
      completed = true;
      break;
    }
    const entry = eventSchema.parse(JSON.parse(payload)).choices[0];
    answer += entry?.delta?.content ?? '';
    if (entry?.finish_reason === 'stop') {
      completed = true;
    }
  }
  if (!completed) {
    throw new Error('응답이 중단되었습니다.');
  }
  return z.string().trim().min(1).max(maxLength).parse(answer);
}

interface ChatOptions {
  readonly key: string;
  readonly messages: readonly {
    readonly role: string;
    readonly content: string;
  }[];
  readonly maxTokens: number;
  readonly maxLength: number;
  readonly signal: AbortSignal;
}
export async function completeRaon({
  key,
  messages,
  maxTokens,
  maxLength,
  signal,
}: ChatOptions): Promise<string> {
  const response = await fetch(
    'https://raon-api.krafton.ai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + key,
      },
      cache: 'no-store',
      redirect: 'error',
      signal,
      body: JSON.stringify({
        model: RAON_MODEL,
        stream: true,
        temperature: 0.25,
        reasoning_effort: 'none',
        max_completion_tokens: maxTokens,
        messages,
      }),
    },
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('모델을 호출하지 못했습니다.');
  }
  const stream = await readLimitedText(response.body, 512 * 1024);
  if (!stream) {
    throw new Error('응답 형식이 올바르지 않습니다.');
  }
  return parseReply(stream, maxLength);
}
