import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { readLimitedText } from './limited-text';

export { RAON_MODEL, completeRaon } from '@project-c/contracts/raon';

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
    readonly maxRequestBytes?: number;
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
  const raw = await readLimitedText(
    request.body,
    options.maxRequestBytes ?? 192 * 1024,
  ).catch(() => null);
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
