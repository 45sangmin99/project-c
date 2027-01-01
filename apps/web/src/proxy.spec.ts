import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ACCESS_TOKEN_SECONDS } from '@project-c/contracts';
import { findIdentityUser } from '@project-c/database';
import { getIdentityConfig } from './lib/server/identity-config';
import {
  signAccessToken,
  verifyAccessToken,
} from './lib/server/identity-tokens';
import { createSigningKey } from './lib/server/signing-key.fixture';
import { config as proxyConfig, proxy } from './proxy';

vi.mock('server-only', () => ({}));
vi.mock('@project-c/database', () => ({
  createDatabase: vi.fn(() => ({})),
  findIdentityUser: vi.fn(async () => null),
}));

const ORIGIN = 'https://example.org';
const ACCESS = '__Host-sphinx-access';
const SESSION = '__Host-sphinx-session';
const refreshToken = 'r'.repeat(43);
const user = { id: randomUUID(), name: '테스터' };

beforeEach(() => {
  vi.mocked(findIdentityUser).mockResolvedValue(null);
  vi.stubEnv('SPHINX_SQLITE_PATH', undefined);
  vi.stubEnv('AUTH_ENABLED', 'true');
  vi.stubEnv('AUTH_URL', ORIGIN);
  vi.stubEnv('AUTH_JWT_PRIVATE_KEY', createSigningKey());
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/example');
  vi.stubEnv('AUTH_GITHUB_ID', 'id');
  vi.stubEnv('AUTH_GITHUB_SECRET', 'secret');
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  globalThis.sphinxIdentityDb = undefined;
});

function readConfig() {
  const config = getIdentityConfig();
  if (!config) {
    throw new Error('테스트 설정 오류');
  }
  return config;
}

function visit(cookies: Record<string, string>) {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  return proxy(new NextRequest(`${ORIGIN}/problems`, { headers: { cookie } }));
}

/** 프록시가 화면과 API로 넘긴 쿠키 */
const readForwarded = (response: Response) =>
  response.headers.get('x-middleware-request-cookie') ?? '';

test('액세스 토큰이 유효하면 DB를 읽지 않고 그대로 보낸다', async () => {
  const token = await signAccessToken(readConfig(), user);
  const response = await visit({ [ACCESS]: token, [SESSION]: refreshToken });
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(findIdentityUser).not.toHaveBeenCalled();
});

test('만료됐거나 없으면 리프레시 토큰으로 새로 만들어 이 요청부터 쓴다', async () => {
  vi.mocked(findIdentityUser).mockResolvedValue(user);
  const now = Date.now();
  vi.useFakeTimers({
    now: now - ACCESS_TOKEN_SECONDS * 1000,
    toFake: ['Date'],
  });
  const expired = await signAccessToken(readConfig(), user);
  vi.setSystemTime(now);

  const cases: Record<string, string>[] = [
    {},
    { [ACCESS]: expired },
    { [ACCESS]: 'broken' },
  ];
  for (const accessCookies of cases) {
    const response = await visit({ ...accessCookies, [SESSION]: refreshToken });
    const renewed = response.cookies.get(ACCESS);
    expect(renewed).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: ACCESS_TOKEN_SECONDS,
    });
    const verified = await verifyAccessToken(readConfig(), renewed?.value);
    expect(verified?.user).toEqual(user);
    expect(readForwarded(response)).toContain(`${ACCESS}=${renewed?.value}`);
    // 리프레시 토큰은 바꾸지 않는다. 여러 탭이 동시에 요청해도 서로 로그아웃시키지 않는다.
    expect(response.cookies.get(SESSION)).toBeUndefined();
  }
});

test('로그아웃한 리프레시 토큰이면 두 쿠키를 지우고 화면에도 넘기지 않는다', async () => {
  const response = await visit({ [SESSION]: refreshToken });
  expect(findIdentityUser).toHaveBeenCalled();
  expect(response.cookies.get(ACCESS)?.maxAge).toBe(0);
  expect(response.cookies.get(SESSION)?.maxAge).toBe(0);
  expect(readForwarded(response)).not.toContain(refreshToken);
});

test('DB에 연결하지 못하면 로그아웃시키지 않는다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(findIdentityUser).mockRejectedValue(new Error('연결 실패'));
  const response = await visit({ [SESSION]: refreshToken });
  expect(response.headers.get('set-cookie')).toBeNull();
});

test('로그인한 적이 없거나 로그인을 켜지 않은 서버에서는 아무것도 하지 않는다', async () => {
  expect((await visit({})).headers.get('set-cookie')).toBeNull();
  vi.stubEnv('AUTH_JWT_PRIVATE_KEY', undefined);
  expect(getIdentityConfig()).toBeNull();
  const response = await visit({ [SESSION]: refreshToken });
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(findIdentityUser).not.toHaveBeenCalled();
});

test('로그인과 로그아웃, 정적 파일은 거치지 않는다', () => {
  const [source] = proxyConfig.matcher;
  const pattern = new RegExp(`^${source}$`);
  for (const path of [
    '/',
    '/invite/token',
    '/api/auth/status',
    '/api/proctoring/sessions',
    '/api/company/exams',
  ]) {
    expect(pattern.test(path), path).toBe(true);
  }
  for (const path of [
    '/api/auth/login/github',
    '/api/auth/logout',
    '/api/auth/callback/google',
    '/api/auth/jwks',
    '/_next/static/chunk.js',
    '/health.txt',
  ]) {
    expect(pattern.test(path), path).toBe(false);
  }
});

test.each(['', '__Host-sphinx-guest=1; '])(
  '비회원 %s 체험 경로만 브라우저 자격과 같은 출처로 연다',
  async (guest) => {
    const origin = 'https://sphinxjudge.duckdns.org';
    vi.stubEnv('AUTH_URL', origin);
    vi.stubEnv('API_ORIGIN', 'http://api:4000');
    const id = randomUUID();
    const base = '/api/v1/attempts/trial';
    const cookie = guest + '__Host-sphinx-trial=' + 'x'.repeat(43);
    const page = '/problems/wishket/solve?trial=' + id;
    const review = '/problems/wishket/review?trial=' + id;
    const ws = '/ws/v1/attempts/' + id;
    const request = (
      path: string,
      method = 'GET',
      headers: Record<string, string> = {},
    ) =>
      proxy(
        new NextRequest(origin + path, {
          method,
          headers: { cookie, origin, ...headers },
        }),
      );
    const csrf = { 'X-Sphinx-Trial': '1', 'Content-Type': 'application/json' };
    const anonymous = { cookie: guest };
    expect(
      (await request(base + '/info/wishket', 'GET', anonymous)).status,
    ).toBe(200);
    const session = await request(base + '/session', 'POST', {
      ...csrf,
      ...anonymous,
    });
    expect(session.headers.get('x-middleware-rewrite')).toBe(
      'http://api:4000' + base + '/session',
    );
    expect(
      (await request(base, 'POST', { ...csrf, ...anonymous })).status,
    ).toBe(403);
    expect((await request(base, 'POST', csrf)).status).toBe(200);
    expect((await request(base + '/' + id + '/submit', 'POST')).status).toBe(
      403,
    );
    expect(
      (
        await request(base + '/' + id + '/submit', 'POST', {
          ...csrf,
          origin: 'https://other.test',
        })
      ).status,
    ).toBe(403);
    expect(
      (await request(base + '/' + id + '/submit', 'POST', csrf)).status,
    ).toBe(200);
    for (const path of [page, review]) {
      expect((await request(path)).headers.get('cache-control')).toContain(
        'no-store',
      );
      expect((await request(path, 'GET', anonymous)).status).toBe(403);
      expect((await request(path + '&attempt=' + id)).status).toBe(403);
      expect((await request(path + '&case=sample')).status).toBe(403);
      expect((await request(path + '&trial=' + id)).status).toBe(403);
    }
    const upgrade = { upgrade: 'websocket' };
    expect(
      (await request(ws, 'GET', upgrade)).headers.get('x-middleware-rewrite'),
    ).toBe('http://api:4000' + ws);
    expect(
      (await request(ws, 'GET', { ...upgrade, origin: 'https://other.test' }))
        .status,
    ).toBe(403);
    if (guest) {
      expect(
        (await request('/api/v1/attempts/' + id + '/submit', 'POST', csrf))
          .status,
      ).toBe(403);
      expect(
        (await request('/api/v1/attempts/trial-other', 'POST', csrf)).status,
      ).toBe(403);
      expect(
        (await request(ws, 'GET', { ...upgrade, ...anonymous })).status,
      ).toBe(403);
    }
    expect(findIdentityUser).not.toHaveBeenCalled();
  },
);

test('회원 세션이 있는 탭은 체험 쿠키가 남아도 페이지·결과·API에 접근할 수 없다', async () => {
  const id = randomUUID();
  const token = await signAccessToken(readConfig(), user);
  for (const member of [`${ACCESS}=${token}`, `${SESSION}=${refreshToken}`]) {
    for (const path of [
      '/problems/wishket/solve?trial=' + id,
      '/problems/wishket/review?trial=' + id,
      '/api/v1/attempts/trial/' + id + '/analysis/written',
      '/api/v1/attempts/trial/info/wishket',
    ]) {
      const response = await proxy(
        new NextRequest(ORIGIN + path, {
          headers: {
            cookie: `${member}; __Host-sphinx-trial=${'x'.repeat(43)}`,
          },
        }),
      );
      expect(response.status, path).toBe(403);
      expect(response.headers.get('cache-control')).toContain('no-store');
    }
  }
  const member = await proxy(
    new NextRequest(ORIGIN + '/problems/wishket/solve?attempt=' + id, {
      headers: {
        cookie: `${ACCESS}=${token}; __Host-sphinx-trial=${'x'.repeat(43)}`,
      },
    }),
  );
  expect(member.status).toBe(200);
});

test('게스트는 공개 페이지만 열고 회원 갱신, 글쓰기, 응시, 관리자 API를 쓸 수 없다', async () => {
  const origin = 'https://sphinxjudge.duckdns.org';
  vi.stubEnv('AUTH_URL', origin);
  vi.stubEnv('API_ORIGIN', 'http://api:4000');
  const request = (path: string, method = 'GET') =>
    proxy(
      new NextRequest(origin + path, {
        method,
        headers: {
          cookie: `__Host-sphinx-guest=1; ${SESSION}=${refreshToken}; ${ACCESS}=old`,
        },
      }),
    );
  for (const path of [
    '/home',
    '/problems',
    '/problems/abc-123',
    '/community/1',
    '/api/auth/status',
  ]) {
    const response = await request(path);
    expect(response.status, path).toBe(200);
    expect(readForwarded(response)).toBe('__Host-sphinx-guest=1');
  }
  for (const path of [
    '/operator',
    '/author',
    '/activity',
    '/company/hiring',
    '/problems/a/solve',
    '/community/new',
  ]) {
    const response = await request(path);
    expect(response.status, path).toBe(303);
    expect(new URL(response.headers.get('location')!).pathname).toBe('/login');
  }
  expect((await request('/api/admin/members')).status).toBe(403);
  expect((await request('/api/practice-problems', 'POST')).status).toBe(403);
  expect(findIdentityUser).not.toHaveBeenCalled();
});
