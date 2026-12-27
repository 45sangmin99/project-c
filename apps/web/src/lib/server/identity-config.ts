import 'server-only';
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
  dbUrl: string;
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
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});
const clientSchema = z.object({
  id: z.string().trim().min(1),
  secret: z.string().trim().min(1),
});

export function getIdentityConfig(): IdentityConfig | null {
  const parsed = configSchema.safeParse(process.env);
  if (!parsed.success) {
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
    dbUrl: parsed.data.DATABASE_URL,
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
