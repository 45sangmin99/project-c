import { generateKeyPairSync, sign } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { currentUser } from './identity';
import { getReturnPath } from './identity-config';
import {
  callback,
  jwks,
  login,
  loginForDevelopment,
  loginAsGuest,
  loginAsTestAdmin,
  logout,
  status,
} from './identity-routes';
import { createSigningKey } from './signing-key.fixture';
import {
  createDatabase,
  hasTestAdmin,
  issueIdentitySession,
  revokeIdentitySession,
} from '@project-c/database';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 't'.repeat(43) }) }),
}));
vi.mock('@project-c/database', () => ({
  TEST_ADMIN_PROFILE: {
    subject: 'dev:test-admin',
    provider: 'github',
    name: '테스트 관리자',
  },
  hasTestAdmin: vi.fn(async () => false),
  createDatabase: vi.fn(() => ({})),
  issueIdentitySession: vi.fn(async () => 's'.repeat(43)),
  revokeIdentitySession: vi.fn(),
  findIdentityUser: vi.fn(async () => null),
}));

const ORIGIN = 'https://example.org';
beforeEach(() => {
  vi.stubEnv('SPHINX_SQLITE_PATH', undefined);
  vi.stubEnv('AUTH_ENABLED', 'true');
  vi.stubEnv('AUTH_URL', ORIGIN);
  vi.stubEnv('AUTH_JWT_PRIVATE_KEY', createSigningKey());
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/example');
  vi.stubEnv('AUTH_GITHUB_ID', 'github-id');
  vi.stubEnv('AUTH_GITHUB_SECRET', 'github-secret');
  vi.stubEnv('AUTH_GOOGLE_ID', 'google-id');
  vi.stubEnv('AUTH_GOOGLE_SECRET', 'google-secret');
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  globalThis.sphinxIdentityDb = undefined;
});

function post(origin: string) {
  return new NextRequest(
    ORIGIN + '/api/auth/login/github?returnTo=/connections',
    { method: 'POST', headers: { origin } },
  );
}

test('기본 비활성화와 미설정 상태에서 데이터베이스에 연결하지 않는다', async () => {
  vi.stubEnv('AUTH_ENABLED', undefined);
  expect(await currentUser()).toBeNull();
  expect(await (await status()).json()).toEqual({
    isEnabled: false,
    providers: [],
    user: null,
    isAdmin: false,
  });
  expect((await login(post(ORIGIN), 'github')).status).toBe(404);
  vi.stubEnv('AUTH_ENABLED', 'true');
  vi.stubEnv('AUTH_URL', 'http://example.org');
  expect(await currentUser()).toBeNull();
  expect(createDatabase).not.toHaveBeenCalled();
});

test('설정이 완성된 제공자만 반환하고 외부 출처 로그인·로그아웃을 차단한다', async () => {
  vi.stubEnv('AUTH_GOOGLE_SECRET', '');
  expect(await (await status()).json()).toEqual({
    isEnabled: true,
    providers: ['github'],
    user: null,
    isAdmin: false,
  });
  expect((await login(post(ORIGIN), 'google')).status).toBe(404);
  expect((await login(post('https://outside.example'), 'github')).status).toBe(
    403,
  );
  expect((await logout(post('https://outside.example'))).status).toBe(403);
  expect(revokeIdentitySession).not.toHaveBeenCalled();
  const done = await logout(post(ORIGIN));
  expect(done.status).toBe(204);
  expect(revokeIdentitySession).toHaveBeenCalledWith({}, 't'.repeat(43));
  expect(done.cookies.get('__Host-sphinx-session')?.maxAge).toBe(0);
  expect(done.cookies.get('__Host-sphinx-access')?.maxAge).toBe(0);
});

test('외부 사이트와 경로 정규화 우회를 로그인 후 이동 경로에서 제외한다', () => {
  for (const path of [
    '//outside.example',
    'https://outside.example',
    '/\\outside.example',
    '/x/..//outside.example',
  ]) {
    expect(getReturnPath(ORIGIN, path)).toBe('/');
  }
});

test('Google은 nonce와 PKCE를 쓰며 잘못된 state와 제공자 변경은 교환 전에 거절한다', async () => {
  const start = await login(post(ORIGIN), 'google');
  const url = new URL(start.headers.get('location')!);
  expect(url.searchParams.get('nonce')).toBeTruthy();
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  const flow = start.cookies.get('__Host-sphinx-oauth')!;
  expect(flow).toMatchObject({
    secure: true,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
  for (const provider of ['google', 'github'] as const) {
    const failure = await callback(
      new NextRequest(ORIGIN + '/?state=wrong&code=test', {
        headers: { cookie: flow.name + '=' + flow.value },
      }),
      provider,
    );
    expect(failure.headers.get('location')).toBe(ORIGIN + '/login?error=oauth');
    expect(failure.cookies.get(flow.name)?.maxAge).toBe(0);
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(issueIdentitySession).not.toHaveBeenCalled();
});

test('GitHub 응답에서 고유 번호와 이름만 세션 생성에 넘긴다', async () => {
  const start = await login(post(ORIGIN), 'github');
  const url = new URL(start.headers.get('location')!);
  expect(url.searchParams.get('redirect_uri')).toBe(
    ORIGIN + '/api/auth/callback/github',
  );
  expect(url.searchParams.get('code_challenge')).toBeTruthy();
  const flow = start.cookies.get('__Host-sphinx-oauth')!;
  vi.mocked(fetch)
    .mockResolvedValueOnce(
      Response.json({
        access_token: 'provider-token',
        token_type: 'bearer',
        scope: '',
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        id: 123,
        login: 'tester',
        name: null,
        email: 'test@example.com',
      }),
    );
  const finish = await callback(
    new NextRequest(
      // GitHub은 자기 이름을 iss로 함께 보낸다(RFC 9207).
      ORIGIN +
        '/?code=test&iss=https%3A%2F%2Fgithub.com%2Flogin%2Foauth&state=' +
        url.searchParams.get('state'),
      { headers: { cookie: flow.name + '=' + flow.value } },
    ),
    'github',
  );
  expect(finish.headers.get('location')).toBe(ORIGIN + '/connections');
  expect(issueIdentitySession).toHaveBeenCalledWith(
    {},
    {
      profile: { provider: 'github', subject: '123', name: 'tester' },
      previousToken: 't'.repeat(43),
      expiresAt: expect.any(Date),
    },
  );
  expect(finish.cookies.get('__Host-sphinx-session')).toMatchObject({
    value: 's'.repeat(43),
    httpOnly: true,
    secure: true,
    maxAge: 14 * 24 * 60 * 60,
  });
  // 앞서 로그인한 계정의 토큰을 이어 쓰지 않는다.
  expect(finish.cookies.get('__Host-sphinx-access')?.maxAge).toBe(0);
  expect(finish.headers.get('set-cookie')).not.toContain('provider-token');
});

test('이용이 정지된 회원은 세션 없이 로그인 화면으로 보내고 이유를 알린다', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('AUTH_URL', 'http://127.0.0.1:3000');
  vi.mocked(issueIdentitySession).mockResolvedValueOnce(null);
  const response = await loginForDevelopment(
    new NextRequest('http://127.0.0.1:3000/api/auth/login/dev?as=applicant', {
      method: 'POST',
      headers: { origin: 'http://127.0.0.1:3000' },
    }),
  );
  expect(response.headers.get('location')).toBe(
    'http://127.0.0.1:3000/login?error=suspended',
  );
  expect(response.cookies.get('sphinx-session')).toMatchObject({
    value: '',
    maxAge: 0,
  });
});

test('로그인에 실패하면 인증 코드와 토큰 없이 이유만 기록한다', async () => {
  const log = vi.spyOn(console, 'error').mockReturnValue(undefined);
  const attempt = async (query: string) => {
    const start = await login(post(ORIGIN), 'github');
    const state = new URL(start.headers.get('location')!).searchParams.get(
      'state',
    );
    const flow = start.cookies.get('__Host-sphinx-oauth')!;
    await callback(
      new NextRequest(`${ORIGIN}/?state=${state}&${query}`, {
        headers: { cookie: flow.name + '=' + flow.value },
      }),
      'github',
    );
    return String(log.mock.lastCall?.[0]);
  };

  expect(
    await attempt('code=secret-code&iss=https%3A%2F%2Foutside.example'),
  ).toContain('"iss"');
  vi.mocked(fetch).mockResolvedValueOnce(
    Response.json({ error: 'incorrect_client_credentials' }, { status: 400 }),
  );
  expect(await attempt('code=secret-code')).toContain(
    'incorrect_client_credentials',
  );
  vi.mocked(fetch)
    .mockResolvedValueOnce(
      Response.json({ access_token: 'provider-token', token_type: 'bearer' }),
    )
    .mockResolvedValueOnce(Response.json({ id: 123, login: 'tester' }));
  vi.mocked(issueIdentitySession).mockRejectedValueOnce(
    new Error('Failed query: params: secret-name', {
      cause: Object.assign(new Error('거절'), { code: '42501' }),
    }),
  );
  expect(await attempt('code=secret-code')).toContain('42501');
  expect(JSON.stringify(log.mock.calls)).not.toMatch(
    /secret-code|provider-token|secret-name|github-secret/,
  );
  log.mockRestore();
});

test('Google 공개 키로 서명을 검증하고 이름과 sub만 저장한다', async () => {
  const start = await login(post(ORIGIN), 'google');
  const url = new URL(start.headers.get('location')!);
  const flow = start.cookies.get('__Host-sphinx-oauth')!;
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const key = {
    ...publicKey.export({ format: 'jwk' }),
    kid: 'test',
    alg: 'RS256',
    use: 'sig',
  };
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'https://accounts.google.com',
    aud: 'google-id',
    sub: 'google-123',
    iat: now,
    exp: now + 60,
    nonce: url.searchParams.get('nonce'),
    name: '테스터',
    email: 'test@example.com',
  };
  const input = [{ alg: 'RS256', kid: 'test' }, claims]
    .map((x) => Buffer.from(JSON.stringify(x)).toString('base64url'))
    .join('.');
  const signature = sign('sha256', Buffer.from(input), privateKey).toString(
    'base64url',
  );
  vi.mocked(fetch)
    .mockResolvedValueOnce(
      Response.json({
        access_token: 'provider-token',
        token_type: 'Bearer',
        id_token: input + '.' + signature,
      }),
    )
    .mockResolvedValueOnce(Response.json({ keys: [key] }));
  const finish = await callback(
    new NextRequest(
      ORIGIN + '/?code=test&state=' + url.searchParams.get('state'),
      { headers: { cookie: flow.name + '=' + flow.value } },
    ),
    'google',
  );
  expect(finish.headers.get('location')).toBe(ORIGIN + '/connections');
  expect(issueIdentitySession).toHaveBeenCalledWith(
    {},
    expect.objectContaining({
      profile: { provider: 'google', subject: 'google-123', name: '테스터' },
    }),
  );
  expect(finish.headers.get('set-cookie')).not.toContain('provider-token');
});

test('공개 키만 내보내고, 로그인을 켜지 않았으면 404다', async () => {
  const { keys } = await jwks().json();
  expect(keys).toHaveLength(1);
  expect(Object.keys(keys[0]).toSorted()).toEqual(
    ['alg', 'crv', 'kty', 'use', 'x', 'y'].toSorted(),
  );
  vi.stubEnv('AUTH_JWT_PRIVATE_KEY', '{"kty":"EC"}');
  expect(jwks().status).toBe(404);
});

test('개발용 담당자 로그인은 실행 포트에서만 허용하고 원래 시험 목록으로 돌아간다', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('AUTH_URL', undefined);
  vi.stubEnv('PORT', '3031');
  const address = 'http://localhost:3031';
  function enter(origin: string) {
    return loginForDevelopment(
      new NextRequest(
        address + '/api/auth/login/dev?as=company&returnTo=/company/exams',
        {
          method: 'POST',
          headers: { origin, 'sec-fetch-site': 'same-origin' },
        },
      ),
    );
  }
  const response = await enter(address);
  expect(response.status).toBe(303);
  expect(response.headers.get('location')).toBe(address + '/company/exams');
  expect((await enter('http://localhost:3000')).status).toBe(403);
  vi.stubEnv('AUTH_URL', 'http://127.0.0.1:3031');
  const localLogin = (host: string) =>
    loginForDevelopment(
      new NextRequest(
        address + '/api/auth/login/dev?as=company&returnTo=/company/exams',
        {
          method: 'POST',
          headers: { host, origin: address, 'sec-fetch-site': 'same-origin' },
        },
      ),
    );
  expect((await localLogin('localhost:3031')).headers.get('location')).toBe(
    address + '/company/exams',
  );
  expect((await localLogin('localhost:3000')).status).toBe(403);
  vi.stubEnv('AUTH_URL', ORIGIN);
  expect((await enter(address)).status).toBe(403);
});

test('개발용 계정은 배포 빌드에서 쓸 수 없고, 로컬에서도 정해 둔 계정과 같은 출처만 받는다', async () => {
  const enter = (role: string, origin: string) =>
    loginForDevelopment(
      new NextRequest(
        `${origin}/api/auth/login/dev?as=${role}&returnTo=//outside.example`,
        { method: 'POST', headers: { origin } },
      ),
    );
  for (const mode of ['production', 'test']) {
    vi.stubEnv('NODE_ENV', mode);
    expect((await enter('applicant', ORIGIN)).status).toBe(404);
  }
  expect(issueIdentitySession).not.toHaveBeenCalled();

  vi.stubEnv('NODE_ENV', 'development');
  expect((await enter('grader', ORIGIN)).status).toBe(404);
  expect((await enter('constructor', ORIGIN)).status).toBe(404);
  expect((await enter('applicant', 'https://outside.example')).status).toBe(
    403,
  );
  const done = await enter('applicant', ORIGIN);
  expect(done.headers.get('location')).toBe(`${ORIGIN}/`);
  expect(issueIdentitySession).toHaveBeenCalledOnce();
});

const dev = 'https://sphinxjudge.duckdns.org';
const visit = (path: string, origin = dev) =>
  new NextRequest(dev + '/api/auth/login/' + path, {
    method: 'POST',
    headers: { origin },
  });

test('배포 호스트가 dev이고 같은 출처로 제출한 경우에만 테스트 로그인과 게스트 로그인이 열린다', async () => {
  for (const loginAs of [loginAsTestAdmin, loginAsGuest]) {
    expect((await loginAs(visit('test'))).status).toBe(404);
  }
  vi.stubEnv('AUTH_URL', dev);
  vi.stubEnv('API_ORIGIN', 'http://api:4000');
  for (const loginAs of [loginAsTestAdmin, loginAsGuest]) {
    expect((await loginAs(visit('test', ORIGIN))).status).toBe(403);
  }
  expect((await loginForDevelopment(visit('dev?as=admin'))).status).toBe(404);
  expect(issueIdentitySession).not.toHaveBeenCalled();
});

test('게스트는 기존 세션을 폐기하고 응시 화면 대신 공개 목록을 본다', async () => {
  vi.stubEnv('AUTH_URL', dev);
  vi.stubEnv('API_ORIGIN', 'http://api:4000');
  const guest = await loginAsGuest(
    visit('guest?returnTo=/problems/test/solve'),
  );
  expect(guest.headers.get('location')).toBe(dev + '/problems');
  expect(guest.cookies.get('__Host-sphinx-guest')).toMatchObject({
    value: '1',
    httpOnly: true,
    secure: true,
    path: '/',
  });
  for (const key of ['access', 'session', 'oauth']) {
    expect(guest.cookies.get('__Host-sphinx-' + key)?.maxAge).toBe(0);
  }
  expect(revokeIdentitySession).toHaveBeenCalledWith({}, 't'.repeat(43));
  expect(issueIdentitySession).not.toHaveBeenCalled();
  expect(
    (await loginAsGuest(visit('guest?returnTo=/community/notice'))).headers.get(
      'location',
    ),
  ).toBe(dev + '/community/notice');
  const done = await logout(visit('guest'));
  expect(done.cookies.get('__Host-sphinx-guest')?.maxAge).toBe(0);
});

test('비밀번호 없이 준비된 테스트 관리자만 선택하고 기존 쿠키를 교체한다', async () => {
  vi.stubEnv('AUTH_URL', dev);
  vi.stubEnv('API_ORIGIN', 'http://api:4000');
  const request = visit('test?as=admin&userId=other&returnTo=//other.example');
  expect((await loginAsTestAdmin(request)).headers.get('location')).toBe(
    dev + '/login?error=test',
  );
  expect(issueIdentitySession).not.toHaveBeenCalled();
  vi.mocked(hasTestAdmin).mockResolvedValueOnce(true);
  const response = await loginAsTestAdmin(request);
  expect(response.status).toBe(303);
  expect(response.headers.get('location')).toBe(dev + '/operator');
  expect(issueIdentitySession).toHaveBeenCalledWith(
    {},
    expect.objectContaining({
      profile: {
        subject: 'dev:test-admin',
        provider: 'github',
        name: '테스트 관리자',
      },
      previousToken: 't'.repeat(43),
    }),
  );
  expect(response.cookies.get('__Host-sphinx-session')).toMatchObject({
    httpOnly: true,
    secure: true,
    maxAge: 3600,
  });
  expect(response.cookies.get('__Host-sphinx-guest')?.maxAge).toBe(0);
  expect(response.cookies.get('__Host-sphinx-access')?.maxAge).toBe(0);
});
