import { createHmac, timingSafeEqual } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { hasFields, isSession, isSize, PROVIDERS } from './protocol.mjs';

const ID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const CLAIMS = ['v', 'sub', 'aud', 'provider', 'mode', 'jti', 'exp', 'problem'];

function requireValid(condition) {
  if (!condition) {
    throw new Error('Invalid terminal request');
  }
}

// Only the gateway can write to this directory. Persist an empty, exclusive
// marker across restarts for each consumed ID, never the ticket or its contents.
function replayGuard(workspace) {
  const directory = join(workspace, '.terminal-used');
  mkdirSync(directory, { mode: 0o700, recursive: true });
  const stat = lstatSync(directory);
  requireValid(
    stat.isDirectory() && stat.uid === process.getuid() && !(stat.mode & 0o077),
  );
  let sweepAt = 0;
  return function consume(id, now) {
    if (now >= sweepAt) {
      for (const entry of readdirSync(directory)) {
        const path = join(directory, entry);
        if (ID.test(entry) && lstatSync(path).mtimeMs < now - 120_000) {
          rmdirSync(path);
        }
      }
      sweepAt = now + 60_000;
    }
    mkdirSync(join(directory, id), { mode: 0o700 });
  };
}

export function createVerifier({
  owner,
  key,
  site,
  workspace,
  providers = PROVIDERS,
}) {
  requireValid(typeof owner === 'string' && /^[a-f0-9]{64}$/.test(owner));
  requireValid(typeof key === 'string' && Buffer.byteLength(key.trim()) >= 32);
  requireValid(
    typeof site === 'string' &&
      site.startsWith('https://') &&
      new URL(site).origin === site,
  );
  requireValid(
    Array.isArray(providers) &&
      providers.length > 0 &&
      providers.every((name) => PROVIDERS.includes(name)),
  );
  const consume = replayGuard(workspace);

  return function authorize(frame) {
    requireValid(hasFields(frame, ['ticket', 'cols', 'rows']) && isSize(frame));
    const { ticket, cols, rows } = frame;
    requireValid(
      typeof ticket === 'string' && /^[\w-]{1,2048}\.[\w-]{43}$/.test(ticket),
    );
    const [body, signature] = ticket.split('.');
    const expected = createHmac('sha256', key).update(body).digest('base64url');
    requireValid(
      timingSafeEqual(Buffer.from(expected), Buffer.from(signature)),
    );
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    requireValid(hasFields(payload, CLAIMS) && isSession(payload));
    const { v, sub, aud, exp, jti, provider, mode, problem } = payload;
    const now = Date.now();
    const seconds = Math.floor(now / 1000);
    requireValid(
      v === 1 &&
        sub === owner &&
        aud === 'terminal' &&
        providers.includes(provider),
    );
    requireValid(
      Number.isSafeInteger(exp) && seconds < exp && exp <= seconds + 60,
    );
    requireValid(typeof jti === 'string' && ID.test(jti));
    consume(jti, now);
    return { provider, mode, problem, cols, rows };
  };
}
