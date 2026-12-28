import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { MATERIALS } from '../task';
import { askRaon } from './raon';
import { readLimitedText } from './limited-text';

const turnSchema = z.strictObject({
  question: z.string().trim().min(1).max(2000),
  files: z
    .array(z.enum([...MATERIALS, 'draft']))
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
  draft: z.string().max(4000).optional(),
  answer: z.string().trim().max(4000),
  mode: z.enum(['demo', 'model', 'pending']),
});
const requestSchema = z.strictObject({
  turns: z
    .array(turnSchema)
    .min(1)
    .max(8)
    .refine((turns) =>
      turns.every((turn, i) =>
        i === turns.length - 1
          ? turn.mode === 'pending' && !turn.answer
          : turn.mode !== 'pending' && Boolean(turn.answer),
      ),
    ),
});

// 계정이 없는 체험용 호출은 로컬로 한정하고, 로컬 빌드는 명시적으로 켜야 한다.
function isLocalRequest(headers: Headers) {
  const origin = headers.get('origin');
  const host = headers.get('host');
  const peer = headers.get('x-forwarded-for');
  const enabled =
    process.env.NODE_ENV === 'development' ||
    (process.env.NODE_ENV === 'production' &&
      process.env.YEOUL_LOCAL_MODEL === '1');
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

export async function POST(request: Request): Promise<Response> {
  if (!isLocalRequest(request.headers)) {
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
  const result = requestSchema.safeParse(body);
  if (!result.success) {
    return new Response(null, { status: 400 });
  }
  const key = await readKey().catch(() => null);
  if (!key) {
    return new Response(null, { status: 503 });
  }
  if (!takeSlot()) {
    return new Response(null, { status: 429 });
  }
  const timeout = AbortSignal.timeout(15_000);
  try {
    const answer = await askRaon({
      key,
      turns: result.data.turns,
      signal: AbortSignal.any([request.signal, timeout]),
    });
    return Response.json(
      { answer, mode: 'model' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return new Response(null, { status: timeout.aborted ? 504 : 502 });
  }
}
