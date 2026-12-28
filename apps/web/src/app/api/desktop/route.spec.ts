import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { currentUser } from '../../../lib/server/identity';
import { terminalSchema } from '../../../lib/desktop';
import { createSigningKey } from '../../../lib/server/signing-key.fixture';
import { GET, POST } from './route';

vi.mock('server-only', () => ({}));
vi.mock('../../../lib/server/identity', () => ({ currentUser: vi.fn() }));

const site = 'https://sphinx.example';
const owner = randomUUID();
const binding = {
  origin: 'https://private.example',
  key: randomBytes(32).toString('hex'),
  providers: ['codex'],
};
const request = {
  action: 'terminal',
  owner,
  mode: 'chat',
  problem: randomUUID(),
  provider: 'codex',
};

beforeEach(() => {
  vi.stubEnv('AUTH_ENABLED', 'true');
  vi.stubEnv('AUTH_JWT_PRIVATE_KEY', createSigningKey());
  vi.stubEnv('AUTH_URL', site);
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/test');
  vi.stubEnv('AUTH_GITHUB_ID', 'test');
  vi.stubEnv('AUTH_GITHUB_SECRET', 'test');
  vi.stubEnv('SPHINX_DESKTOP_BINDINGS', JSON.stringify({ [owner]: binding }));
  vi.mocked(currentUser).mockResolvedValue({ id: owner, name: '테스터' });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function post(body: unknown, origin = site) {
  return POST(
    new Request(site + '/api/desktop', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

test('로그인과 작업 소유권, 출처, 허용 도구와 작업 구분을 확인한다', async () => {
  expect((await post(request, 'https://bad.example')).status).toBe(403);
  expect((await post({ ...request, owner: randomUUID() })).status).toBe(403);
  expect((await post({ ...request, provider: 'claude' })).status).toBe(403);
  expect((await post({ ...request, problem: '../home' })).status).toBe(400);
  expect((await post({ ...request, problem: 'account' })).status).toBe(400);
  expect(
    (await post({ ...request, mode: 'login', problem: 'account' })).status,
  ).toBe(200);
  vi.mocked(currentUser).mockResolvedValue(null);
  expect((await post(request)).status).toBe(401);
  expect(await (await GET()).json()).toEqual({ owner: null, providers: [] });
});

test('30초짜리 티켓을 발행하고 사용자에게 서명키를 노출하지 않는다', async () => {
  expect(await (await GET()).json()).toEqual({ owner, providers: ['codex'] });
  const { url, ticket } = terminalSchema.parse(
    await (await post(request)).json(),
  );
  expect(url).toEqual('wss://private.example/terminal');
  const [payload, mac] = ticket.split('.');
  expect(mac).toBe(
    createHmac('sha256', binding.key).update(payload).digest('base64url'),
  );
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  expect(claims).toMatchObject({
    sub: createHash('sha256')
      .update('sphinx:desktop:' + owner)
      .digest('hex'),
    aud: 'terminal',
    problem: request.problem,
    provider: 'codex',
    mode: 'chat',
  });
  expect(claims.exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(30);
  expect(JSON.stringify(claims)).not.toContain(binding.key);
});

test('공유 설정을 거부하고 파일은 지정된 서버로만 보낸다', async () => {
  const send = vi.fn(async () => Response.json({ files: [] }));
  vi.stubGlobal('fetch', send);
  const body = {
    owner,
    action: 'read',
    problem: request.problem,
    origin: 'https://bad.example',
  };
  expect((await post(body)).status).toBe(200);
  expect(send).toHaveBeenCalledWith(
    binding.origin + '/files',
    expect.objectContaining({
      body: JSON.stringify({ action: 'read', problem: request.problem }),
      redirect: 'error',
    }),
  );
  vi.stubEnv(
    'SPHINX_DESKTOP_BINDINGS',
    JSON.stringify({ [owner]: binding, [randomUUID()]: binding }),
  );
  expect((await post(request)).status).toBe(403);
});
