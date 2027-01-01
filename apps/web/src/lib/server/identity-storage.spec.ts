import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GET, POST } from '../../app/api/attempt/route';
import { createStudio } from '../../components/solver/solver';
import { currentUser, endSession, getDatabase, startSession } from './identity';
import { getIdentityConfig } from './identity-config';
import { checkPlaygroundStorage } from './identity-storage';
import { renewAccessToken } from './identity-tokens';
import { createSigningKey } from './signing-key.fixture';

vi.mock('server-only', () => ({}));
const session = vi.hoisted(() => ({ token: '', access: '' }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => ({
      value: name.endsWith('access') ? session.access : session.token,
    }),
  }),
}));

const ORIGIN = 'https://sphinx.example';
let directory: string;
function closeStorage() {
  globalThis.sphinxPlaygroundDb?.close();
  globalThis.sphinxPlaygroundDb = undefined;
}
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'sphinx-web-'));
  vi.stubEnv('SPHINX_SQLITE_PATH', join(directory, 'sphinx.sqlite'));
  vi.stubEnv('DATABASE_URL', undefined);
  vi.stubEnv('AUTH_ENABLED', 'true');
  vi.stubEnv('AUTH_URL', ORIGIN);
  vi.stubEnv('AUTH_JWT_PRIVATE_KEY', createSigningKey());
  vi.stubEnv('AUTH_GITHUB_ID', 'test');
  vi.stubEnv('AUTH_GITHUB_SECRET', 'test');
  vi.stubEnv('AUTH_GOOGLE_ID', undefined);
  vi.stubEnv('AUTH_GOOGLE_SECRET', undefined);
});
afterEach(() => {
  session.token = '';
  session.access = '';
  closeStorage();
  rmSync(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

test('DB 초기화만으로 로그인을 켜지 않고 경로가 잘못되면 다른 DB를 쓰지 않는다', async () => {
  vi.stubEnv('AUTH_GITHUB_SECRET', undefined);
  expect(checkPlaygroundStorage()).toBe(true);
  expect(getIdentityConfig()).toBeNull();
  expect(await currentUser()).toBeNull();
  vi.stubEnv('AUTH_GITHUB_SECRET', 'test');
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/example');
  expect(getIdentityConfig()?.storage.kind).toBe('sqlite');
  vi.stubEnv('SPHINX_SQLITE_PATH', 'relative.sqlite');
  expect(getIdentityConfig()).toBeNull();
  expect(() => checkPlaygroundStorage()).toThrow();
  vi.stubEnv('SPHINX_SQLITE_PATH', undefined);
  expect(checkPlaygroundStorage()).toBe(false);
  expect(getIdentityConfig()?.storage.kind).toBe('postgres');
});

test('웹 인증과 풀이 API가 같은 SQLite 파일을 공유하고 재시작 후에도 복원한다', async () => {
  const config = getIdentityConfig();
  if (!config) {
    throw new Error('테스트 설정 오류');
  }
  expect(checkPlaygroundStorage()).toBe(true);
  expect(getDatabase(config)).toBe(globalThis.sphinxPlaygroundDb);
  session.token =
    (await startSession(config, {
      provider: 'github',
      subject: '123',
      name: '회원',
    })) ?? '';
  const renewal = await renewAccessToken(config, {
    accessToken: undefined,
    refreshToken: session.token,
  });
  if (renewal.status !== 'renewed') {
    throw new Error('토큰을 만들지 못했습니다.');
  }
  session.access = renewal.token;
  const user = await currentUser();
  if (!user) {
    throw new Error('로그인 실패');
  }
  const owner = user.id;
  const key = 'project-c:submission:1001';
  const value = {
    studio: createStudio(),
    usedSeconds: 5,
    submittedAt: 42,
    answers: null,
  };
  const url = ORIGIN + '/api/attempt?' + new URLSearchParams({ owner, key });
  const write = (payload: unknown) =>
    POST(
      new Request(url, {
        method: 'POST',
        headers: { origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
  expect((await write({ owner, key, value })).status).toBe(204);
  closeStorage();
  expect(await currentUser()).toEqual(user);
  expect(await (await GET(new Request(url))).json()).toEqual({ value });
  const answer = {
    owner,
    key,
    value: { ...value, answers: ['설명'] },
    expectedSubmittedAt: 42,
  };
  expect((await write(answer)).status).toBe(204);
  expect((await write(answer)).status).toBe(409);
  expect(await (await GET(new Request(url))).json()).toEqual({
    value: answer.value,
  });
  await endSession(config);
  // 로그아웃하면 새 토큰을 만들 수 없다. 이미 만든 토큰은 만료될 때까지 남는다.
  expect(
    await renewAccessToken(config, {
      accessToken: undefined,
      refreshToken: session.token,
    }),
  ).toEqual({ status: 'ended' });
  session.access = '';
  expect((await GET(new Request(url))).status).toBe(401);
});
