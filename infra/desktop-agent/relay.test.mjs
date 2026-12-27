import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createFilesHandler } from './files.mjs';
import { createGateway, openRunner } from './gateway.mjs';
import { createRelayFixture } from './relay-fixture.mjs';
import { createRegistry } from './relay-registry.mjs';
import { postFiles } from './relay-wire.mjs';
import { startMetrics } from './relay-metrics.mjs';
import { connectAgent } from './reverse-agent.mjs';
import { createRunner } from './runner.mjs';

async function cluster(t) {
  const url = process.env.SPHINX_TEST_REDIS_URL;
  if (!url) return createRelayFixture(t);
  const { createClient } = await import('redis');
  const redis = createClient({ url, socket: { reconnectStrategy: false } });
  redis.on('error', () => t.diagnostic('Test registry unavailable'));
  await redis.connect();
  const registry = createRegistry(redis, { prefix: 'test:' + randomUUID() });
  const fixture = await createRelayFixture(t, { registry });
  t.after(() => {
    if (redis.isOpen) redis.destroy();
  });
  return fixture;
}

async function workspace(t, env, user, node) {
  const root = mkdtempSync('/tmp/relay-test-');
  const work = join(root, 'ws');
  const home = join(root, 'home');
  mkdirSync(work, { mode: 0o700 });
  mkdirSync(home, { mode: 0o700 });
  const paths = { workspace: work, home, ...user, site: env.site };
  const pty = join(root, 'pty');
  const socketPath = join(root, 'gateway');
  const runner = createRunner({
    ...paths,
    spawn(file, args, opts) {
      assert.equal(file, '/opt/cli/bin/codex');
      assert.deepEqual(args, []);
      assert.equal(opts.env.HOME, home);
      assert.equal(opts.env.SPHINX_DESKTOP_KEY, undefined);
      let output, stop;
      return {
        onExit(cb) {
          stop = cb;
        },
        onData(cb) {
          output = cb;
          cb('ready');
        },
        write: (data) => output('got:' + data),
        resize: (cols, rows) => output(cols + 'x' + rows),
        kill: () => stop({ exitCode: 0 }),
      };
    },
  });
  const gateway = createGateway({
    ...paths,
    files: createFilesHandler(paths),
    connectRunner: () => openRunner(pty),
  });
  runner.listen(pty);
  gateway.listen(socketPath);
  await Promise.all([once(runner, 'listening'), once(gateway, 'listening')]);
  const config = {
    ...user,
    origin: node.agentOrigin,
    ca: env.ca,
    site: env.site,
    socketPath,
  };
  const registered = Promise.withResolvers();
  const agent = connectAgent({
    ...config,
    onReady: () => registered.resolve(),
  });
  agent.once('close', () =>
    registered.reject(new Error('Agent not registered')),
  );
  t.after(() => {
    agent.terminate();
    gateway.close();
    runner.close();
    rmSync(root, { recursive: true, force: true });
  });
  await registered.promise;
  return { config, agent, work };
}

function sign(user, claims) {
  const encoded = Buffer.from(
    JSON.stringify({
      v: 1,
      sub: user.owner,
      exp: Math.floor(Date.now() / 1000) + 30,
      jti: randomUUID(),
      ...claims,
    }),
  ).toString('base64url');
  return (
    encoded +
    '.' +
    createHmac('sha256', user.key).update(encoded).digest('base64url')
  );
}

function terminal(user, problem) {
  return {
    ticket: sign(user, {
      aud: 'terminal',
      provider: 'codex',
      mode: 'chat',
      problem,
    }),
    cols: 80,
    rows: 25,
  };
}

function files(env, user, operation, signBody = operation) {
  const digest = createHash('sha256')
    .update(JSON.stringify(signBody))
    .digest('hex');
  const ticket = sign(user, { aud: 'files', digest });
  return postFiles({
    peer: env.a.publicOrigin,
    tls: { ca: env.ca },
    site: env.site,
    body: Buffer.from(JSON.stringify(operation)),
    ticket,
  });
}

async function browser(t, env, node) {
  const socket = new WebSocket(
    node.publicOrigin.replace('https:', 'wss:') + '/terminal',
    { ca: env.ca, origin: env.site },
  );
  socket.on('error', () => socket.terminate());
  t.after(() => socket.terminate());
  await once(socket, 'open');
  return socket;
}
async function exchange(socket, frame, expected) {
  const pending = once(socket, 'message', {
    signal: AbortSignal.timeout(3000),
  });
  socket.send(JSON.stringify(frame));
  const [message, binary] = await pending;
  assert.equal(binary, false);
  assert.equal(message.toString(), expected);
}
async function rejected(socket, frame) {
  const pending = once(socket, 'close', { signal: AbortSignal.timeout(3000) });
  socket.send(JSON.stringify(frame));
  return (await pending)[0];
}
async function waitFor(fn) {
  for (let i = 0; i < 80; i++) {
    if (await fn()) return;
    await delay(20);
  }
  assert.fail('Timed out waiting for relay cleanup');
}

test(
  'browser A → mTLS relay B → private gateway → isolated runner, including files, replay and reconnect',
  { timeout: 15000 },
  async (t) => {
    const env = await cluster(t);
    const [user, other] = env.users;
    const problem = randomUUID();
    const { work, agent, config } = await workspace(t, env, user, env.b);
    await workspace(t, env, other, env.a);
    assert.equal((await env.registry.lookup(user.owner)).node, 'relay-b');
    const duplicate = connectAgent({ ...config, origin: env.a.agentOrigin });
    assert.equal((await once(duplicate, 'close'))[0], 1013);
    const seed = {
      action: 'seed',
      problem,
      files: [{ name: 'answer.txt', text: 'starter', editable: true }],
    };
    assert.equal((await files(env, user, seed)).status, 200);
    writeFileSync(join(work, problem, 'answer.txt'), 'edited');
    const read = { action: 'read', problem };
    const result = await files(env, user, read);
    assert.equal(result.status, 200);
    assert.equal(JSON.parse(result.body).files[0].text, 'edited');
    assert.notEqual((await files(env, other, read)).status, 200);
    assert.equal(
      (await files(env, user, { action: 'finish', problem }, read)).status,
      403,
    );
    const start = terminal(user, problem);
    const client = await browser(t, env, env.a);
    await exchange(client, start, 'ready');
    await exchange(client, { type: 'input', data: 'hello' }, 'got:hello');
    await exchange(client, { type: 'resize', cols: 90, rows: 30 }, '90x30');
    client.send(
      JSON.stringify({ type: 'renew', ticket: terminal(user, problem).ticket }),
    );
    await exchange(client, { type: 'input', data: 'renewed' }, 'got:renewed');
    assert.equal((await files(env, user, read)).status, 409);
    const second = await browser(t, env, env.b);
    assert.equal(await rejected(second, terminal(user, problem)), 1013);
    client.close();
    await once(client, 'close');
    await waitFor(async () => (await files(env, user, read)).status === 200);
    assert.equal(await rejected(await browser(t, env, env.b), start), 1008);
    const bad = terminal({ ...user, key: other.key }, problem);
    assert.equal(await rejected(await browser(t, env, env.a), bad), 1008);
    const next = await browser(t, env, env.b);
    await exchange(next, terminal(user, problem), 'ready');
    const end = once(next, 'close');
    agent.terminate();
    await end;
    await waitFor(async () => !(await env.registry.lookup(user.owner)));
    const back = Promise.withResolvers();
    const replacement = connectAgent({
      ...config,
      origin: env.a.agentOrigin,
      onReady: () => back.resolve(),
    });
    t.after(() => replacement.terminate());
    await back.promise;
    assert.equal((await env.registry.lookup(user.owner)).node, 'relay-a');
    assert.equal((await files(env, user, read)).status, 200);
    assert.equal(
      (await files(env, user, { action: 'finish', problem })).status,
      200,
    );
  },
);

test(
  'drain preserves existing sessions and mTLS peer listener does not accept a browser',
  { timeout: 12000 },
  async (t) => {
    const env = await cluster(t);
    const user = env.users[0];
    const { work } = await workspace(t, env, user, env.b);
    const problem = randomUUID();
    mkdirSync(join(work, problem));
    const client = await browser(t, env, env.a);
    await exchange(client, terminal(user, problem), 'ready');
    env.a.drain();
    await exchange(
      client,
      { type: 'input', data: 'still open' },
      'got:still open',
    );
    assert.equal(env.a.stats().browsers, 1);
    assert.equal(env.b.stats().agents, 1);
    assert.equal(env.b.stats().peers, 1);
    await assert.rejects(browser(t, env, env.a));
    await assert.rejects(browser(t, env, { publicOrigin: env.b.peerOrigin }));
  },
);

test('CloudWatch samples count browser, agent and peer channels without individual IDs', () => {
  const lines = [];
  const stop = startMetrics(
    { stats: () => ({ browsers: 12, agents: 9, peers: 4 }) },
    'sphinx-relay',
    (line) => lines.push(JSON.parse(line)),
  );
  stop();
  assert.equal(lines[0].ActiveConnections, 25);
  assert.equal(lines[0].AutoScalingGroupName, 'sphinx-relay');
  assert.deepEqual(lines[0]._aws.CloudWatchMetrics[0].Dimensions, [
    ['AutoScalingGroupName'],
  ]);
});
