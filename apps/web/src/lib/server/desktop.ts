import 'server-only';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  providerSchema,
  type DesktopAccess,
  type DesktopRequest,
} from '../desktop';

const bindingSchema = z.strictObject({
  origin: z
    .url({ protocol: /^https$/ })
    .refine((url) => new URL(url).origin === url),
  key: z
    .string()
    .min(32)
    .refine((key) => key.trim() === key),
  providers: z.array(providerSchema).min(1).max(3),
});
type Binding = z.infer<typeof bindingSchema>;

export function bindingFor(owner: string): Binding | null {
  try {
    const bindings = z
      .record(z.uuid(), bindingSchema)
      .parse(JSON.parse(process.env.SPHINX_DESKTOP_BINDINGS ?? '{}'));
    const all = Object.values(bindings);
    if (
      all.length > 3 ||
      new Set(all.map((x) => x.origin)).size !== all.length ||
      new Set(all.map((x) => x.key)).size !== all.length
    )
      return null;
    return bindings[owner] ?? null;
  } catch {
    return null;
  }
}

export function desktopFor(owner: string | null): DesktopAccess {
  return {
    owner,
    providers: owner ? (bindingFor(owner)?.providers ?? []) : [],
  };
}

function digest(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function authorize(binding: Binding, input: DesktopRequest) {
  const { owner, ...operation } = input;
  const body = JSON.stringify(operation);
  const claims =
    operation.action === 'terminal'
      ? {
          aud: 'terminal',
          provider: operation.provider,
          mode: operation.mode,
          problem: operation.problem,
        }
      : { aud: 'files', digest: digest(body) };
  const payload = Buffer.from(
    JSON.stringify({
      ...claims,
      v: 1,
      sub: digest('sphinx:desktop:' + owner),
      exp: Math.floor(Date.now() / 1000) + 30,
      jti: randomUUID(),
    }),
  ).toString('base64url');
  const mac = createHmac('sha256', binding.key)
    .update(payload)
    .digest('base64url');
  return { ticket: payload + '.' + mac, body };
}

export async function readJson(
  stream: ReadableStream<Uint8Array> | null,
): Promise<unknown> {
  if (!stream) throw new Error('Empty request');
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const item = await reader.read();
    if (item.done) break;
    size += item.value.length;
    if (size > 1536 * 1024) {
      await reader.cancel();
      throw new Error('Request too large');
    }
    chunks.push(item.value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
