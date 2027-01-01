import 'server-only';
import { isAbsolute } from 'node:path';
import {
  ACCESS_COOKIE_SUFFIX,
  LOCAL_COOKIE_PREFIX,
  SECURE_COOKIE_PREFIX,
} from '@project-c/contracts';
import type { IdentityProfile } from '@project-c/database';
import { z } from 'zod';
import {
  parsePrivateJwk,
  type PrivateJwk,
  readOrCreateLocalJwk,
} from './identity-keys';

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
  /** 로컬 개발에서 소셜 로그인 없이 들어갈 수 있는지. 배포 빌드에서는 항상 false다. */
  hasDevLogin: boolean;
  /** 액세스 토큰에 서명하는 키 */
  signingKey: PrivateJwk;
  /** 리프레시 토큰. DB에는 해시만 있다. */
  sessionCookie: string;
  /** 액세스 토큰(JWT) */
  accessCookie: string;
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
const LOCAL_DATABASE_URL =
  'postgres://postgres:postgres@127.0.0.1:5433/project_c';

/** npm run dev로 켰는지. next build로 만든 서버는 항상 production이다. */
function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development';
}
const pgUrlSchema = z.url({ protocol: /^postgres(ql)?$/ });
function getStorageConfig(): IdentityConfig['storage'] | null {
  const path = process.env.SPHINX_SQLITE_PATH;
  if (path !== undefined) {
    return isAbsolute(path) && !path.includes('\0')
      ? { kind: 'sqlite', path }
      : null;
  }
  const result = pgUrlSchema.safeParse(
    process.env.DATABASE_URL ??
      (isDevelopment() ? LOCAL_DATABASE_URL : undefined),
  );
  return result.success ? { kind: 'postgres', dbUrl: result.data } : null;
}
const clientSchema = z.object({
  id: z.string().trim().min(1),
  secret: z.string().trim().min(1),
});

function getSigningKey(): PrivateJwk | null {
  const text = process.env.AUTH_JWT_PRIVATE_KEY;
  return !text && isDevelopment()
    ? readOrCreateLocalJwk()
    : parsePrivateJwk(text);
}

export function getIdentityConfig(): IdentityConfig | null {
  const hasDevLogin = isDevelopment();
  const parsed = configSchema.safeParse(
    hasDevLogin
      ? {
          AUTH_ENABLED: 'true',
          AUTH_URL:
            process.env.AUTH_URL ??
            `http://localhost:${process.env.PORT ?? '3000'}`,
        }
      : process.env,
  );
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
  if (!clients.length && !hasDevLogin) {
    return null;
  }
  const signingKey = getSigningKey();
  if (!signingKey) {
    return null;
  }
  const prefix = secure ? SECURE_COOKIE_PREFIX : LOCAL_COOKIE_PREFIX;
  return {
    clients,
    hasDevLogin,
    signingKey,
    origin: url.origin,
    storage,
    sessionCookie: prefix + 'session',
    accessCookie: prefix + ACCESS_COOKIE_SUFFIX,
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
