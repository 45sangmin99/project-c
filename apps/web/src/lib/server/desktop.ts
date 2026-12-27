import 'server-only';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import {
  providerSchema,
  type DesktopAccess,
  type DesktopRequest,
} from '../desktop';

const relayOriginSchema = z.string().refine((value) => {
  const url = URL.parse(value);
  // 원문도 비교해 자격 증명, 경로, 쿼리, 공백과 URL 정규화로 달라지는 주소를 거절한다.
  return (
    url?.protocol === 'https:' &&
    url.origin === value &&
    url.port !== '0' &&
    (url.hostname.startsWith('[') ||
      z.hostname().safeParse(url.hostname).success)
  );
});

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
const relayBindingSchema = bindingSchema.omit({ origin: true });

// 시험 명단은 읽기 전용으로 배포한다. 웹과 중계를 함께 재시작할 때 교체한다.
let examRoster:
  { path: string; origin: string; seats: Map<string, Binding> } | undefined;
function examBinding(
  path: string,
  origin: string,
  owner: string,
): Binding | null {
  if (!isAbsolute(path)) return null;
  if (examRoster?.path !== path || examRoster.origin !== origin) {
    const data = z
      .record(z.uuid(), relayBindingSchema)
      .parse(JSON.parse(readFileSync(path, 'utf8')));
    const entries = Object.entries(data);
    if (
      entries.length < 1 ||
      entries.length > 1000 ||
      new Set(entries.map(([, seat]) => seat.key)).size !== entries.length
    )
      return null;
    const seats = new Map<string, Binding>();
    for (const [id, seat] of entries) seats.set(id, { ...seat, origin });
    examRoster = { path, origin, seats };
  }
  return examRoster.seats.get(owner) ?? null;
}

export function bindingFor(owner: string): Binding | null {
  try {
    // 릴레이 설정이 잘못됐을 때 직접 연결 모드로 우회하지 않는다.
    const relay = relayOriginSchema
      .optional()
      .parse(process.env.SPHINX_RELAY_ORIGIN);
    const path = process.env.SPHINX_RELAY_ROSTER_FILE;
    if (path !== undefined) {
      if (!relay || process.env.SPHINX_DESKTOP_BINDINGS !== undefined)
        return null;
      return examBinding(path, relay, owner);
    }
    const schema =
      relay === undefined
        ? bindingSchema
        : relayBindingSchema.transform((binding) => ({
            ...binding,
            origin: relay,
          }));
    const bindings = z
      .record(z.uuid(), schema)
      .parse(JSON.parse(process.env.SPHINX_DESKTOP_BINDINGS ?? '{}'));
    const all = Object.values(bindings);
    if (
      all.length > 3 ||
      new Set(all.map((x) => x.key)).size !== all.length ||
      (relay === undefined &&
        new Set(all.map((x) => x.origin)).size !== all.length)
    ) {
      return null;
    }
    return Object.hasOwn(bindings, owner) ? bindings[owner] : null;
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
