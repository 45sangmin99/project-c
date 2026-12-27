import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { currentUser } from '../../../lib/server/identity';
import { terminalSchema } from '../../../lib/desktop';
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
  vi.stubEnv('SPHINX_RELAY_ROSTER_FILE', undefined);
  vi.stubEnv('SPHINX_RELAY_ORIGIN', undefined);
  vi.stubEnv('AUTH_ENABLED', 'true');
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

const relay = 'https://relay.example:8443';
const seat = { key: binding.key, providers: binding.providers };

test('공용 주소에서도 사용자별 키와 주체를 유지하고 브라우저가 지정한 주소는 무시한다', async () => {
  const other = randomUUID();
  const otherSeat = {
    key: randomBytes(32).toString('hex'),
    providers: ['claude'],
  };
  vi.stubEnv('SPHINX_RELAY_ORIGIN', relay);
  vi.stubEnv(
    'SPHINX_DESKTOP_BINDINGS',
    JSON.stringify({ [owner]: seat, [other]: otherSeat }),
  );
  for (const [id, config] of [
    [owner, seat],
    [other, otherSeat],
  ] as const) {
    vi.mocked(currentUser).mockResolvedValue({ id, name: '테스터' });
    expect(await (await GET()).json()).toEqual({
      owner: id,
      providers: config.providers,
    });
    const provider = config.providers[0];
    const { url, ticket } = terminalSchema.parse(
      await (
        await post({ ...request, owner: id, provider, origin: binding.origin })
      ).json(),
    );
    expect(url).toBe('wss://relay.example:8443/terminal');
    const [payload, mac] = ticket.split('.');
    expect(mac).toBe(
      createHmac('sha256', config.key).update(payload).digest('base64url'),
    );
    expect(
      JSON.parse(Buffer.from(payload, 'base64url').toString()),
    ).toMatchObject({
      sub: createHash('sha256')
        .update('sphinx:desktop:' + id)
        .digest('hex'),
      provider,
      aud: 'terminal',
      problem: request.problem,
    });
  }
  expect((await post(request)).status).toBe(403);
  expect((await post({ ...request, owner: other })).status).toBe(403);
});

test('파일 전송도 같은 릴레이를 쓰고 사용자와 본문에 티켓을 묶는다', async () => {
  vi.stubEnv('SPHINX_RELAY_ORIGIN', relay);
  vi.stubEnv('SPHINX_DESKTOP_BINDINGS', JSON.stringify({ [owner]: seat }));
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ files: [] }));
  vi.stubGlobal('fetch', send);
  const operation = { action: 'read', problem: request.problem };
  const response = await post({
    ...operation,
    owner,
    origin: binding.origin,
    relay: 'https://bad.example',
  });
  expect(await response.json()).toEqual({ files: [] });
  const [target, options] = send.mock.calls[0];
  expect(target).toBe(relay + '/files');
  expect(options).toMatchObject({
    redirect: 'error',
    body: JSON.stringify(operation),
  });
  const headers = new Headers(options?.headers);
  expect(headers.get('Origin')).toBe(site);
  const [payload, mac] = headers
    .get('Authorization')!
    .replace(/^Bearer /, '')
    .split('.');
  expect(mac).toBe(
    createHmac('sha256', seat.key).update(payload).digest('base64url'),
  );
  expect(
    JSON.parse(Buffer.from(payload, 'base64url').toString()),
  ).toMatchObject({
    aud: 'files',
    sub: createHash('sha256')
      .update('sphinx:desktop:' + owner)
      .digest('hex'),
    digest: createHash('sha256')
      .update(JSON.stringify(operation))
      .digest('hex'),
  });
});

test('잘못된 릴레이 주소, 혼용, 키 중복, 네 번째 사용자는 연결을 전부 거부한다', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  const second = { ...seat, key: randomBytes(32).toString('hex') };
  const read = { owner, action: 'read', problem: request.problem };
  async function denied(origin: string | undefined, bindings: unknown) {
    vi.stubEnv('SPHINX_RELAY_ORIGIN', origin);
    vi.stubEnv('SPHINX_DESKTOP_BINDINGS', JSON.stringify(bindings));
    expect(await (await GET()).json()).toEqual({ owner, providers: [] });
    expect((await post(request)).status).toBe(403);
    expect((await post(read)).status).toBe(403);
  }
  for (const bad of [
    '',
    ' ',
    'http://relay.example',
    'https://',
    'https://a:b@relay.example',
    'https://relay.example/',
    relay + '/path',
    relay + '?query=1',
    relay + '#fragment',
    ' ' + relay,
    'https://a..b',
    'https://relay.example:0',
  ]) {
    await denied(bad, { [owner]: seat });
  }
  await denied('', { [owner]: binding });
  await denied(relay, {
    [owner]: seat,
    [randomUUID()]: { ...second, origin: binding.origin },
  });
  await denied(undefined, { [owner]: seat });
  await denied(relay, { [owner]: seat, [randomUUID()]: seat });
  await denied(undefined, {
    [owner]: binding,
    [randomUUID()]: { ...second, origin: binding.origin },
  });
  await denied(undefined, {
    [owner]: binding,
    [randomUUID()]: { ...binding, origin: relay },
  });
  const seats: Record<string, typeof seat> = { [owner]: seat };
  for (let i = 1; i < 3; i++) {
    seats[randomUUID()] = { ...seat, key: randomBytes(32).toString('hex') };
  }
  vi.stubEnv('SPHINX_RELAY_ORIGIN', relay);
  vi.stubEnv('SPHINX_DESKTOP_BINDINGS', JSON.stringify(seats));
  expect((await post(request)).status).toBe(200);
  await denied(relay, { ...seats, [randomUUID()]: second });
  expect(send).not.toHaveBeenCalled();
});

test('시험 명단은 공용 중계에서만 최대 1,000명까지 허용하고 일반 3인 설정과 혼합하지 않는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sphinx-roster-'));
  try {
    function roster(seats: Record<string, typeof seat>) {
      const path = join(dir, randomUUID());
      writeFileSync(path, JSON.stringify(seats), { mode: 0o600 });
      vi.stubEnv('SPHINX_RELAY_ROSTER_FILE', path);
    }
    const seats: Record<string, typeof seat> = {};
    for (let i = 0; i < 999; i++) {
      seats[randomUUID()] = { ...seat, key: randomBytes(32).toString('hex') };
    }
    roster(seats);
    vi.stubEnv('SPHINX_DESKTOP_BINDINGS', undefined);
    vi.stubEnv('SPHINX_RELAY_ORIGIN', relay);
    expect((await post(request)).status).toBe(403);
    seats[owner] = seat;
    roster(seats);
    expect((await post(request)).status).toBe(200);
    expect((await post(request)).status).toBe(200);
    vi.stubEnv('SPHINX_DESKTOP_BINDINGS', '{}');
    expect((await post(request)).status).toBe(403);
    vi.stubEnv('SPHINX_DESKTOP_BINDINGS', undefined);
    vi.stubEnv('SPHINX_RELAY_ORIGIN', undefined);
    expect((await post(request)).status).toBe(403);
    vi.stubEnv('SPHINX_RELAY_ORIGIN', relay);
    seats[randomUUID()] = { ...seat, key: randomBytes(32).toString('hex') };
    roster(seats);
    expect((await post(request)).status).toBe(403);
    roster({ [owner]: seat, [randomUUID()]: seat });
    expect((await post(request)).status).toBe(403);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
