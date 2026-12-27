import 'server-only';
import { isAbsolute } from 'node:path';
import type { IdentityProfile } from '@project-c/database';
import { z } from 'zod';

export type Provider = IdentityProfile['provider'];
export type OAuthClient = {
  provider: Provider;
  id: string;
  secret: string;
  redirectUri: string;
};
export type IdentityConfig = {
  origin: string;
  storage:
    { kind: 'sqlite'; path: string } | { kind: 'postgres'; dbUrl: string };
  clients: OAuthClient[];
  sessionCookie: string;
  flowCookie: string;
  cookieOptions: {
    secure: boolean;
    httpOnly: true;
    sameSite: 'lax';
    path: '/';
  };
};

const configSchema = z.object({
  AUTH_ENABLED: z.literal('true'),
  AUTH_URL: z.url(),
});
const pgUrlSchema = z.url({ protocol: /^postgres(ql)?$/ });
function getStorageConfig(): IdentityConfig['storage'] | null {
  const path = process.env.SPHINX_SQLITE_PATH;
  if (path !== undefined) {
    return isAbsolute(path) && !path.includes('\0')
      ? { kind: 'sqlite', path }
      : null;
  }
  const result = pgUrlSchema.safeParse(process.env.DATABASE_URL);
  return result.success ? { kind: 'postgres', dbUrl: result.data } : null;
}
const clientSchema = z.object({
  id: z.string().trim().min(1),
  secret: z.string().trim().min(1),
});

export function getIdentityConfig(): IdentityConfig | null {
  const parsed = configSchema.safeParse(process.env);
  if (!parsed.success) {
    return null;
  }
  const storage = getStorageConfig();
  if (!storage) {
    return null;
  }
  const url = new URL(parsed.data.AUTH_URL);
  const secure = url.protocol === 'https:';
  const local =
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (!secure && !local) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    return null;
  }

  const clients: OAuthClient[] = [];
  for (const provider of ['google', 'github'] as const) {
    const key = 'AUTH_' + provider.toUpperCase();
    const credentials = clientSchema.safeParse({
      id: process.env[key + '_ID'],
      secret: process.env[key + '_SECRET'],
    });
    if (credentials.success) {
      clients.push({
        provider,
        ...credentials.data,
        redirectUri: url.origin + '/api/auth/callback/' + provider,
      });
    }
  }
  if (!clients.length) {
    return null;
  }
  const prefix = secure ? '__Host-sphinx-' : 'sphinx-';
  return {
    clients,
    origin: url.origin,
    storage,
    sessionCookie: prefix + 'session',
    flowCookie: prefix + 'oauth',
    cookieOptions: { secure, httpOnly: true, sameSite: 'lax', path: '/' },
  };
}

export function canPost(headers: Headers, origin: string): boolean {
  const site = headers.get('sec-fetch-site');
  return (
    headers.get('origin') === origin &&
    (site === null || site === 'same-origin')
  );
}

export function getReturnPath(origin: string, path: string | null): string {
  if (
    !path?.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    path.length > 1024
  ) {
    return '/';
  }
  const url = new URL(path, origin);
  const normalized = url.pathname + url.search + url.hash;
  return url.origin === origin &&
    !normalized.startsWith('//') &&
    normalized.length <= 1024
    ? normalized
    : '/';
}
