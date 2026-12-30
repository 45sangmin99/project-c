import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import type { QuickJSContext, QuickJSHandle } from 'quickjs-emscripten-core';
import { z } from 'zod';

const HTML_LIMIT = 96 * 1024;
const TIME_LIMIT_MS = 160;
const encoder = new TextEncoder();
const stateSchema = z
  .record(
    z
      .string()
      .max(320)
      .refine(
        (key) => !['__proto__', 'constructor', 'prototype'].includes(key),
      ),
    z.union([z.string().max(320), z.number(), z.boolean(), z.null()]),
  )
  .refine((state) => Object.keys(state).length <= 40);
const resultSchema = z.object({ html: z.string(), state: stateSchema });

type SurfaceInput = {
  program: string;
  data: unknown;
  state: unknown;
  event?: { code: string; value: string; checked: boolean };
};

let engine: ReturnType<typeof newQuickJSWASMModuleFromVariant> | undefined;

function buildSource({ program, data, state, event }: SurfaceInput): string {
  const parsed = stateSchema.safeParse(state);
  if (!parsed.success) throw new Error('Surface StateError');
  const args = JSON.stringify([
    data,
    parsed.data,
    event?.value ?? '',
    event?.checked ?? false,
  ]);
  if (
    args.length > 1024 * 1024 ||
    program.length + (event?.code.length ?? 0) > 128 * 1024
  ) {
    throw new Error('Surface InputLimit');
  }
  // Only program and event.code are source. JSON.parse preserves data keys as own properties.
  return `${program}
;((data, state, value, checked) => {
  (function(data, state, value, checked) {
${event?.code ?? ''}
  })(data, state, value, checked);
  const html = render(data, state);
  if (typeof html !== 'string') return 'RenderError';
  if (html.length > ${HTML_LIMIT}) return 'HtmlLimit';
  // Reject values JSON would silently omit or convert to null.
  for (const key of Reflect.ownKeys(state)) {
    const v = state[key];
    if (typeof key !== 'string' || !(v === null || typeof v === 'string' ||
        typeof v === 'boolean' || Number.isFinite(v))) return 'StateError';
  }
  return JSON.stringify({html, state});
})(...JSON.parse(${JSON.stringify(args)}))`;
}

function readError(vm: QuickJSContext, error: QuickJSHandle): Error {
  // Never dump the thrown object or expose guest-controlled messages to callers.
  function readString(key: string) {
    return vm
      .getProp(error, key)
      .consume((v) => (vm.typeof(v) === 'string' ? vm.getString(v) : ''));
  }
  const name = readString('name');
  const kind = [
    'ReferenceError',
    'SyntaxError',
    'RangeError',
    'TypeError',
    'InternalError',
  ].includes(name)
    ? name
    : 'Error';
  const line = /surface\.js:(\d{1,7})/.exec(readString('stack'))?.[1];
  return new Error(`Surface ${kind}${line ? ' line ' + line : ''}`);
}

function decodeResult(raw: string) {
  if (['StateError', 'RenderError', 'HtmlLimit'].includes(raw))
    throw new Error('Surface ' + raw);
  if (raw.length > 768 * 1024) throw new Error('Surface OutputLimit');
  let output: unknown;
  try {
    output = JSON.parse(raw);
  } catch {
    throw new Error('Surface OutputError');
  }
  const result = resultSchema.safeParse(output);
  if (!result.success) throw new Error('Surface StateError');
  if (encoder.encode(result.data.html).length > HTML_LIMIT)
    throw new Error('Surface HtmlLimit');
  return result.data;
}

// Only WASM is shared. No host functions, DOM, module loader or queued jobs are exposed.
// HTML remains untrusted and must be sanitized separately before display.
export async function evaluateSurface(input: SurfaceInput): Promise<{
  html: string;
  state: Record<string, unknown>;
}> {
  const source = buildSource(input);
  engine ??= newQuickJSWASMModuleFromVariant(variant);
  const module = await engine;
  const vm = module.newContext();
  try {
    const deadline = performance.now() + TIME_LIMIT_MS;
    const expired = () => performance.now() >= deadline;
    vm.runtime.setMemoryLimit(8 * 1024 * 1024);
    vm.runtime.setMaxStackSize(256 * 1024);
    vm.runtime.setInterruptHandler(expired);
    const result = vm.evalCode(source, 'surface.js', { type: 'global' });
    try {
      if (expired()) throw new Error('Surface TimeoutError');
      if (result.error) throw readError(vm, result.error);
      if (vm.typeof(result.value) !== 'string')
        throw new Error('Surface RenderError');
      return decodeResult(vm.getString(result.value));
    } finally {
      result.dispose();
    }
  } finally {
    vm.dispose();
  }
}
