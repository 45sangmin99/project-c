import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readRelayConfig, serveRelay } from './relay-main.mjs';

const user = randomUUID();
const binding = { key: 'k'.repeat(32), providers: ['codex'] };
const env = {
  SPHINX_SITE: 'https://site.invalid',
  SPHINX_RELAY_NODE: 'relay-a',
  SPHINX_RELAY_PEERS: JSON.stringify({
    'relay-b': 'https://relay-b.invalid:9443',
  }),
  SPHINX_DESKTOP_BINDINGS: JSON.stringify({ [user]: binding }),
  SPHINX_REDIS_URL: 'rediss://user:placeholder@store.invalid:6379/0',
  SPHINX_RELAY_PUBLIC_CERT_FILE: '/public.pem',
  SPHINX_RELAY_PUBLIC_KEY_FILE: '/public.key',
  SPHINX_RELAY_AGENT_CERT_FILE: '/agent.pem',
  SPHINX_RELAY_AGENT_KEY_FILE: '/agent.key',
  SPHINX_RELAY_PEER_CERT_FILE: '/peer.pem',
  SPHINX_RELAY_PEER_KEY_FILE: '/peer.key',
  SPHINX_RELAY_PEER_CA_FILE: '/peer-ca.pem',
};

function parse(overrides) {
  return readRelayConfig({ ...env, ...overrides }, (path) => Buffer.from(path));
}

test('loads independent TLS identities and requires secure, online Redis', () => {
  const config = parse({ SPHINX_REDIS_CA_FILE: '/redis-ca.pem' });
  assert.deepEqual(config.ports, {
    publicServer: 8444,
    agentServer: 8443,
    peerServer: 9443,
  });
  assert.deepEqual(config.bindings, { [user]: binding });
  assert.deepEqual(config.peers, { 'relay-b': 'https://relay-b.invalid:9443' });
  assert.equal(config.publicTls.cert.toString(), '/public.pem');
  assert.equal(config.agentTls.key.toString(), '/agent.key');
  assert.equal(config.peerTls.ca.toString(), '/peer-ca.pem');
  assert.equal(config.redis.disableOfflineQueue, true);
  assert.equal(config.redis.socket.tls, true);
  assert.equal(config.redis.socket.rejectUnauthorized, true);
  assert.equal(config.redis.socket.servername, 'store.invalid');
  assert.equal(config.redis.socket.ca.toString(), '/redis-ca.pem');
  assert.deepEqual(parse({ SPHINX_RELAY_PEERS: undefined }).peers, {});
});

test('rejects insecure endpoints, self references, bad ports and missing TLS paths', () => {
  for (const overrides of [
    { SPHINX_RELAY_NODE: 'NODE.a' },
    { SPHINX_SITE: 'http://insecure.invalid' },
    { SPHINX_RELAY_PUBLIC_PORT: '443' },
    { SPHINX_RELAY_AGENT_PORT: '9443' },
    { SPHINX_RELAY_PEER_PORT: '65536' },
    { SPHINX_RELAY_PEER_PORT: '0x2443' },
    { SPHINX_RELAY_AGENT_KEY_FILE: undefined },
    { SPHINX_RELAY_PEER_CA_FILE: './ca.pem' },
    { SPHINX_REDIS_URL: 'redis://store.invalid' },
    { SPHINX_REDIS_URL: 'rediss://store.invalid/0?tls=false' },
    { SPHINX_REDIS_URL: 'rediss://store.invalid:0' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
  ]) {
    assert.throws(() => parse(overrides), /Invalid/);
  }
  for (const peers of [
    [],
    { 'relay-a': 'https://relay-a.invalid:9443' },
    { 'bad.name': 'https://peer.invalid' },
    { other: 'http://peer.invalid' },
    { other: 'https://user@peer.invalid' },
    { other: 'https://peer.invalid/' },
    { other: 'https://peer.invalid:0' },
    { other: 'https://peer.invalid#frag' },
    { one: 'https://peer.invalid', two: 'https://peer.invalid' },
  ]) {
    assert.throws(
      () => parse({ SPHINX_RELAY_PEERS: JSON.stringify(peers) }),
      /SPHINX_RELAY_PEERS/,
    );
  }
});

test('requires one to three UUID bindings with separate keys and supported providers', () => {
  const entries = Array.from({ length: 4 }, () => [
    randomUUID(),
    { ...binding, key: randomUUID() },
  ]);
  const three = Object.fromEntries(entries.slice(0, 3));
  assert.deepEqual(
    parse({ SPHINX_DESKTOP_BINDINGS: JSON.stringify(three) }).bindings,
    three,
  );
  for (const bindings of [
    null,
    {},
    { bogus: binding },
    Object.fromEntries(entries),
    { [user]: binding, [randomUUID()]: binding },
    { [user]: { ...binding, key: 'short' } },
    { [user]: { ...binding, key: binding.key + ' ' } },
    { [user]: { ...binding, providers: [] } },
    { [user]: { ...binding, providers: ['unknown'] } },
    { [user]: { ...binding, origin: 'https://direct.invalid' } },
  ]) {
    assert.throws(
      () => parse({ SPHINX_DESKTOP_BINDINGS: JSON.stringify(bindings) }),
      /SPHINX_DESKTOP_BINDINGS/,
    );
  }
});

test('startup errors do not log secrets, URLs or parser excerpts', () => {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./relay-main.mjs', import.meta.url))],
    {
      env: { ...env, SPHINX_DESKTOP_BINDINGS: 'invalid-secret-json' },
      encoding: 'utf8',
      timeout: 5000,
    },
  );
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.trim(), 'Relay startup or shutdown failed');
});

function setup() {
  const events = [];
  const signals = new EventEmitter();
  const ready = Promise.withResolvers();
  const client = Object.assign(new EventEmitter(), {
    isOpen: true,
    isReady: false,
    async connect() {
      this.isReady = true;
    },
    get() {},
    set() {},
    eval() {},
    destroy() {
      events.push('destroy');
    },
    async close() {
      events.push('redis');
    },
  });
  const { redis: _redis, ...config } = parse();
  function factory(options) {
    assert.equal(Object.hasOwn(options, 'redis'), false);
    const relay = {
      drain() {
        events.push('drain');
      },
      stats() {
        return { browsers: 0, agents: 0, peers: 0 };
      },
      async close() {
        events.push('relay');
      },
    };
    for (const name of Object.keys(config.ports)) {
      relay[name] = Object.assign(new EventEmitter(), {
        listen(port) {
          events.push(port);
        },
      });
    }
    ready.resolve({ options, relay });
    return relay;
  }
  return {
    events,
    client,
    signals,
    ready,
    start: () => serveRelay(config, client, factory, signals),
  };
}

test('readiness follows the client and shutdown drains leases before Redis', async () => {
  const context = setup();
  const done = context.start();
  const { options } = await context.ready.promise;
  assert.equal(options.isReady(), true);
  context.client.isReady = false;
  assert.equal(options.isReady(), false);
  context.client.isReady = true;
  context.signals.emit('SIGTERM');
  await done;
  assert.deepEqual(context.events, [8444, 8443, 9443, 'relay', 'redis']);
  assert.equal(context.signals.listenerCount('SIGINT'), 0);
});

test('a failed listener closes every server and an interrupted startup opens none', async () => {
  const context = setup();
  const done = context.start();
  const { relay } = await context.ready.promise;
  relay.peerServer.emit('error', new Error('secret'));
  await assert.rejects(done, /Relay listener failed/);
  assert.deepEqual(context.events.slice(-2), ['relay', 'redis']);
  const pending = setup();
  pending.client.connect = () => new Promise(() => {});
  const connecting = pending.start();
  pending.signals.emit('SIGINT');
  await connecting;
  assert.deepEqual(pending.events, ['destroy']);
});

test('file rosters allow up to 1000 unique seats without weakening environment limits', () => {
  const params = {
    ...env,
    SPHINX_DESKTOP_BINDINGS: undefined,
    SPHINX_RELAY_ROSTER_FILE: '/secrets/roster.json',
  };
  const users = Array.from({ length: 1000 }, () => [
    randomUUID(),
    { ...binding, key: randomUUID() },
  ]);
  const read = (path) =>
    path === params.SPHINX_RELAY_ROSTER_FILE
      ? Buffer.from(JSON.stringify(Object.fromEntries(users)))
      : Buffer.from(path);
  assert.equal(
    Object.keys(readRelayConfig(params, read).bindings).length,
    1000,
  );
  assert.throws(() =>
    readRelayConfig(
      { ...params, SPHINX_DESKTOP_BINDINGS: env.SPHINX_DESKTOP_BINDINGS },
      read,
    ),
  );
  assert.throws(() =>
    readRelayConfig({ ...params, SPHINX_RELAY_ROSTER_FILE: 'relative' }, read),
  );
  users.push([randomUUID(), binding]);
  assert.throws(() => readRelayConfig(params, read));
  users.pop();
  users[1][1].key = users[0][1].key;
  assert.throws(() => readRelayConfig(params, read));
  users.length = 0;
  assert.throws(() => readRelayConfig(params, read));
});

test('dynamic routing accepts only a DNS suffix and excludes static peers', () => {
  const valid = {
    SPHINX_RELAY_PEERS: undefined,
    SPHINX_RELAY_PEER_SUFFIX: 'relay.internal',
  };
  assert.equal(parse(valid).peerSuffix, 'relay.internal');
  assert.deepEqual(parse(valid).peers, {});
  assert.throws(() => parse({ ...valid, SPHINX_RELAY_PEERS: '{}' }));
  for (const suffix of [
    '127.0.0.1',
    '*',
    'a..local',
    '-a.internal',
    'https://relay.internal',
    'a.internal:9443',
    'x'.repeat(64) + '.internal',
  ]) {
    assert.throws(() => parse({ ...valid, SPHINX_RELAY_PEER_SUFFIX: suffix }));
  }
});

test('SIGUSR2 drains only once and keeps the relay alive until SIGTERM', async () => {
  const context = setup();
  const done = context.start();
  await context.ready.promise;
  context.signals.emit('SIGUSR2');
  context.signals.emit('SIGUSR2');
  assert.deepEqual(context.events, [8444, 8443, 9443, 'drain']);
  context.signals.emit('SIGTERM');
  await done;
  assert.equal(context.signals.listenerCount('SIGUSR2'), 0);
  assert.deepEqual(context.events.slice(-2), ['relay', 'redis']);
});
