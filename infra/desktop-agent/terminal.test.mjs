import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createGateway, openRunner } from './gateway.mjs';
import { createRunner } from './runner.mjs';
import { createVerifier } from './ticket.mjs';

const site = 'https://test.invalid';
const owner = randomBytes(32).toString('hex');
const key = randomBytes(32).toString('base64url');
const problem = randomUUID();
const size = { cols: 100, rows: 25 };

function sign(changes = {}, secret = key) {
  const body = Buffer.from(
    JSON.stringify({
      v: 1,
      sub: owner,
      aud: 'terminal',
      exp: Math.floor(Date.now() / 1000) + 45,
      provider: 'codex',
      mode: 'chat',
      jti: randomUUID(),
      problem,
      ...changes,
    }),
  ).toString('base64url');
  return (
    body + '.' + createHmac('sha256', secret).update(body).digest('base64url')
  );
}

function makePaths(t) {
  const root = mkdtempSync('./.mock-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const workspace = join(root, 'workspace');
  mkdirSync(home);
  mkdirSync(join(workspace, problem), { recursive: true });
  return { owner, key, site, home, workspace };
}

async function serve(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'ws://127.0.0.1:' + server.address().port;
}

async function fixture(t, options = {}) {
  const paths = makePaths(t);
  const calls = [];
  const runner = createRunner({
    ...paths,
    spawn(file, args, config) {
      const child = {
        file,
        args,
        config,
        onData(callback) {
          this.output = callback;
          callback('\x1b[32m준비\x1b[0m');
        },
        onExit(callback) {
          this.exit = callback;
        },
        resize(cols, rows) {
          this.size = { cols, rows };
        },
        write(text) {
          this.output(text);
        },
        kill(signal) {
          this.signal = signal;
          this.exit({ exitCode: 1, signal });
        },
      };
      calls.push(child);
      return child;
    },
  });
  const ipc = resolve(paths.home, 'pty');
  let connectRunner;
  if (Buffer.byteLength(ipc) < 100 && !/[?#:%]/.test(ipc)) {
    runner.listen(ipc);
    await once(runner, 'listening');
    t.after(() => runner.close());
    connectRunner = () => openRunner(ipc);
  } else {
    // Unix socket path length limits vary across Linux and macOS.
    const url = await serve(t, runner);
    connectRunner = () => new WebSocket(url);
  }
  const gateway = await serve(
    t,
    createGateway({
      ...paths,
      ...options,
      connectRunner,
    }),
  );
  async function client(origin = site, path = '/terminal') {
    const socket = new WebSocket(gateway + path, { origin });
    t.after(() => socket.terminate());
    await once(socket, 'open');
    return socket;
  }
  return { calls, client, gateway, ...paths };
}

async function start(context, changes) {
  const socket = await context.client();
  const ready = once(socket, 'message');
  socket.send(JSON.stringify({ ticket: sign(changes), ...size }));
  const [raw, binary] = await ready;
  assert.equal(binary, false);
  assert.equal(raw.toString(), '\x1b[32m준비\x1b[0m');
  return socket;
}

test('owner, site, key and provider configuration fail closed', (t) => {
  const config = makePaths(t);
  for (const change of [
    { key: 'short' },
    { owner: 'me' },
    { site: 'http://test.invalid' },
    { site: site + '/login' },
    { providers: [] },
    { providers: ['shell'] },
  ]) {
    assert.throws(() => createVerifier({ ...config, ...change }));
  }
});

test('reject malformed, forged, expired, cross-owner and cross-audience tickets', (t) => {
  const config = makePaths(t);
  const authorize = createVerifier({ ...config, providers: ['codex'] });
  const now = Math.floor(Date.now() / 1000);
  for (const change of [
    { sub: 'a'.repeat(64) },
    { v: 2 },
    { aud: 'files' },
    { provider: 'claude' },
    { provider: '__proto__' },
    { mode: 'exec' },
    { mode: 'login' },
    { problem: '../home' },
    { problem: '1001' },
    { problem: 'account' },
    { jti: null },
    { exp: now + 90 },
    { exp: now },
    { exp: now + 1.25 },
    { args: ['-c'] },
  ]) {
    assert.throws(() => authorize({ ticket: sign(change), ...size }));
  }
  for (const ticket of [
    '',
    sign({}, 'wrong'),
    sign() + '=',
    sign() + '.extra',
  ]) {
    assert.throws(() => authorize({ ticket, ...size }));
  }
});

test('consumed IDs survive gateway restart and expose no payload', (t) => {
  const config = makePaths(t);
  const jti = randomUUID();
  const ticket = sign({ jti });
  assert.deepEqual(createVerifier(config)({ ticket, ...size }), {
    ...size,
    provider: 'codex',
    mode: 'chat',
    problem,
  });
  assert.throws(() => createVerifier(config)({ ticket, ...size }));
  const directory = join(config.workspace, '.terminal-used');
  assert.deepEqual(readdirSync(directory), [jti]);
  assert.deepEqual(readdirSync(join(directory, jti)), []);
});

test('only exact site and path reach the terminal, HTTP stays with files handler', async (t) => {
  const { client, gateway } = await fixture(t, {
    files: (req, res) => res.end(req.url),
  });
  await assert.rejects(client('https://other.invalid'), /403/);
  await assert.rejects(client(site, '/terminal?ticket=forbidden'), /403/);
  const response = await fetch(gateway.replace('ws:', 'http:') + '/files');
  assert.equal(await response.text(), '/files');
});

test('bad first frames never open a PTY', async (t) => {
  const { client, calls } = await fixture(t);
  for (const frame of [
    Buffer.from('{}'),
    'x',
    { type: 'input', data: 'text' },
    { ...size, ticket: sign(), rows: 0 },
    { ...size, ticket: sign(), cols: 513 },
    { ...size, ticket: sign(), cols: 1.5 },
    { ...size, ticket: sign(), command: 'sh' },
  ]) {
    const socket = await client();
    const closed = once(socket, 'close');
    socket.send(Buffer.isBuffer(frame) ? frame : JSON.stringify(frame));
    assert.equal((await closed)[0], 1008);
  }
  assert.equal(calls.length, 0);
});

for (const [provider, file, login, logout] of [
  ['codex', 'codex', ['login', '--device-auth'], ['logout']],
  ['claude', 'claude', ['auth', 'login'], ['auth', 'logout']],
  ['antigravity', 'agy', ['login', '--no-browser'], ['logout']],
]) {
  test(
    provider + ' uses fixed argv, private home, and no inherited environment',
    async (t) => {
      const context = await fixture(t);
      for (const [mode, args] of [
        ['login', login],
        ['logout', logout],
        ['chat', []],
      ]) {
        const chat = mode === 'chat';
        const socket = await start(context, {
          mode,
          provider,
          problem: chat ? problem : 'account',
        });
        const child = context.calls.at(-1);
        assert.equal(child.file, '/opt/cli/bin/' + file);
        assert.deepEqual(child.args, args);
        assert.equal(
          child.config.cwd,
          chat ? join(context.workspace, problem) : context.home,
        );
        assert.equal(child.config.env.HOME, context.home);
        assert.deepEqual(Object.keys(child.config.env).sort(), [
          'HOME',
          'LANG',
          'LOGNAME',
          'PATH',
          'TERM',
          'USER',
        ]);
        const closed = once(socket, 'close');
        child.exit({ exitCode: 0 });
        assert.equal((await closed)[0], 1000);
      }
    },
  );
}

test('only one PTY, preserve input and resize, close on unknown commands', async (t) => {
  const context = await fixture(t);
  const first = await start(context);
  const duplicate = await context.client();
  const busy = once(duplicate, 'close');
  duplicate.send(JSON.stringify({ ticket: sign(), ...size }));
  assert.equal((await busy)[0], 1013);
  assert.equal(context.calls.length, 1);
  const resized = { cols: 90, rows: 35 };
  first.send(JSON.stringify({ ...resized, type: 'resize' }));
  const reply = once(first, 'message');
  first.send(JSON.stringify({ type: 'input', data: '한글\r' }));
  assert.equal((await reply)[0].toString(), '한글\r');
  assert.deepEqual(context.calls[0].size, resized);
  const closed = once(first, 'close');
  first.send(JSON.stringify({ type: 'exec', data: 'id' }));
  assert.equal((await closed)[0], 1008);
  await waitForKill(context.calls[0]);
});

async function waitForKill(child) {
  for (let count = 0; count < 100 && !child.signal; count++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(child.signal, 'SIGKILL');
}

test('no PTY for symlinked or absent attempt directories', async (t) => {
  const context = await fixture(t);
  const link = randomUUID();
  symlinkSync('../home', join(context.workspace, link));
  for (const id of [link, randomUUID()]) {
    const socket = await context.client();
    const closed = once(socket, 'close');
    socket.send(JSON.stringify({ ticket: sign({ problem: id }), ...size }));
    assert.equal((await closed)[0], 1011);
  }
  assert.equal(context.calls.length, 0);
});

test('missing auth, lost browser, idle and max duration tear down sessions', async (t) => {
  for (const action of ['auth', 'disconnect', 'idle', 'total']) {
    const timeouts = { auth: 1000, idle: 1000, total: 1000, [action]: 70 };
    const context = await fixture(t, { timeouts });
    const socket =
      action === 'auth' ? await context.client() : await start(context);
    const closed = once(socket, 'close');
    if (action === 'disconnect') {
      socket.terminate();
    }
    const [code] = await closed;
    if (action !== 'disconnect') {
      assert.equal(code, 1008);
    }
    if (action !== 'auth') {
      await waitForKill(context.calls[0]);
    }
  }
});

test('a terminal without renewal loses its lease, even after input', async (t) => {
  const context = await fixture(t, { timeouts: { lease: 120 } });
  const socket = await start(context);
  const closed = once(socket, 'close');
  const repeat = setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'input', data: 'x' }));
    }
  }, 25);
  t.after(() => clearInterval(repeat));
  assert.equal((await closed)[0], 1008);
  await waitForKill(context.calls[0]);
});

test('matching renew extends only the lease and never reaches the PTY', async (t) => {
  const context = await fixture(t, { timeouts: { lease: 240 } });
  const socket = await start(context);
  const closed = once(socket, 'close');
  const replies = [];
  socket.on('message', (chunk) => replies.push(chunk.toString()));
  await new Promise((resolve) => setTimeout(resolve, 150));
  socket.send(JSON.stringify({ type: 'renew', ticket: sign() }));
  await new Promise((resolve) => setTimeout(resolve, 140));
  assert.equal(socket.readyState, WebSocket.OPEN);
  socket.send(JSON.stringify({ type: 'input', data: 'ok' }));
  assert.equal((await closed)[0], 1008);
  assert.deepEqual(replies, ['ok']);
  assert.equal(context.calls.length, 1);
  await waitForKill(context.calls[0]);
});

test(
  'renewals cannot keep idle or overlong terminals alive',
  { timeout: 3000 },
  async (t) => {
    for (const clock of ['idle', 'total']) {
      const context = await fixture(t, {
        timeouts: { [clock]: 150, lease: 500 },
      });
      const socket = await start(context);
      const closed = once(socket, 'close');
      const renew = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'renew', ticket: sign() }));
        }
      }, 40);
      t.after(() => clearInterval(renew));
      assert.equal((await closed)[0], 1008);
      clearInterval(renew);
      await waitForKill(context.calls[0]);
    }
  },
);

test('renewals reject switched sessions, replay, bad signatures and unexpected fields', async (t) => {
  const login = { mode: 'login', problem: 'account' };
  const repeat = sign();
  for (const [initial, ticket, extra] of [
    [{}, sign({ provider: 'claude' })],
    [{}, sign({ problem: randomUUID() })],
    [login, sign({ ...login, mode: 'logout' })],
    [{}, sign({}, 'wrong')],
    [{}, sign(), { cols: 80 }],
    [{}, repeat],
  ]) {
    const context = await fixture(t);
    const socket = await start(context, initial);
    const closed = once(socket, 'close');
    const frame = JSON.stringify({ type: 'renew', ticket, ...extra });
    if (ticket === repeat) {
      socket.send(frame);
    }
    socket.send(frame);
    assert.equal((await closed)[0], 1008);
    await waitForKill(context.calls[0]);
  }
});

test('all /files actions conflict during an active terminal and resume after closure', async (t) => {
  let handled = 0;
  const context = await fixture(t, {
    files: (_req, res) => {
      handled++;
      res.writeHead(200).end();
    },
  });
  const socket = await start(context);
  const url = context.gateway.replace('ws:', 'http:') + '/files';
  for (const action of ['seed', 'read', 'finish']) {
    const response = await fetch(url, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    assert.equal(response.status, 409);
  }
  assert.equal(handled, 0);
  const closed = once(socket, 'close');
  socket.close();
  await closed;
  await waitForKill(context.calls[0]);
  assert.equal((await fetch(url, { method: 'POST' })).status, 200);
  assert.equal(handled, 1);
});
