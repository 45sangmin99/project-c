import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createRegistry } from './relay-registry.mjs';

const owner = randomBytes(32).toString('hex');
const lease = { node: 'relay-1', id: randomUUID() };
const url = process.env.SPHINX_TEST_REDIS_URL;

function unexpectedCommand() {
  assert.fail('Validation must finish before sending Redis commands');
}

const offline = {
  get: unexpectedCommand,
  set: unexpectedCommand,
  eval: unexpectedCommand,
};

test('rejects unsafe registry configuration and malformed owners before Redis', async () => {
  assert.throws(() => createRegistry(null), TypeError);
  for (const prefix of [
    '',
    null,
    'two words',
    '*',
    '{slot}',
    'a::b',
    'a:',
    'x'.repeat(129),
  ]) {
    assert.throws(() => createRegistry(offline, { prefix }), TypeError);
  }
  for (const ttlMs of [null, 99, 150.5, '100', Infinity, NaN]) {
    assert.throws(() => createRegistry(offline, { ttlMs }), RangeError);
  }
  const registry = createRegistry(offline);
  for (const invalid of [
    null,
    [owner],
    'A'.repeat(64),
    'x'.repeat(64),
    owner.slice(1),
    owner + '0',
  ]) {
    for (const method of ['claim', 'renew', 'release', 'lookup']) {
      await assert.rejects(registry[method](invalid, lease), TypeError);
    }
  }
});

test('only stores a DNS label and UUIDv4, never extra connection data', async () => {
  const registry = createRegistry(offline, { ttlMs: 100 });
  for (const invalid of [
    null,
    { id: lease.id },
    { ...lease, ticket: 'not-a-ticket' },
    { ...lease, socket: {} },
    { ...lease, key: 'not-a-key' },
    ...[
      '',
      [lease.node],
      'Relay',
      '-x',
      'x-',
      'a.b',
      'a:80',
      'x'.repeat(64),
    ].map((node) => ({ ...lease, node })),
    { ...lease, id: [lease.id] },
    { ...lease, id: 'not-a-uuid' },
    { ...lease, id: '00000000-0000-7000-8000-000000000000' },
  ]) {
    for (const method of ['claim', 'renew', 'release']) {
      await assert.rejects(registry[method](owner, invalid), TypeError);
    }
  }
  const key = 'sphinx:relay:v1:' + owner;
  const client = {
    ...offline,
    set(actualKey, value, options) {
      assert.equal(actualKey, key);
      assert.equal(value, JSON.stringify(lease));
      assert.deepEqual(options, {
        condition: 'NX',
        expiration: { type: 'PX', value: 30_000 },
      });
      return 'OK';
    },
  };
  const reordered = { id: lease.id, node: lease.node };
  assert.equal(await createRegistry(client).claim(owner, reordered), true);
});

test('distinguishes missing, malformed and unreachable Redis entries', async () => {
  const encoded = JSON.stringify(lease);
  const read = (value) =>
    createRegistry({ ...offline, get: () => value }).lookup(owner);
  assert.equal(await read(null), null);
  assert.deepEqual(await read(encoded), lease);
  for (const value of [
    undefined,
    'untrusted data',
    'null',
    '[]',
    'x'.repeat(129),
    JSON.stringify({ ...lease, node: 'invalid.node' }),
    JSON.stringify({ ...lease, ticket: 'untrusted data' }),
    '{"node":"other",' + encoded.slice(1),
  ]) {
    await assert.rejects(read(value), /Invalid .*lease/);
  }
  const unavailable = () => Promise.reject(new Error('Redis unavailable'));
  const registry = createRegistry({
    get: unavailable,
    set: unavailable,
    eval: unavailable,
  });
  for (const method of ['claim', 'renew', 'release', 'lookup']) {
    await assert.rejects(registry[method](owner, lease), /Redis unavailable/);
  }
});

const redisOptions = {
  skip: url
    ? false
    : 'Set SPHINX_TEST_REDIS_URL to run against a disposable Redis',
  timeout: 10_000,
};

async function connect(t) {
  const { createClient } = await import('redis');
  const client = createClient({
    url,
    socket: { reconnectStrategy: false, connectTimeout: 3000 },
  });
  client.on('error', () => t.diagnostic('Redis test connection error'));
  t.after(() => {
    if (client.isOpen) {
      client.destroy();
    }
  });
  await client.connect();
  return client;
}

test(
  'Redis admits one relay per owner across competing clients',
  redisOptions,
  async (t) => {
    const prefix = 'sphinx:test:' + randomUUID();
    const client = await connect(t);
    const options = { prefix, ttlMs: 5000 };
    const first = createRegistry(client, options);
    const second = createRegistry(await connect(t), options);
    const other = { node: 'relay-2', id: randomUUID() };
    const results = await Promise.all([
      first.claim(owner, lease),
      second.claim(owner, other),
    ]);
    assert.equal(results.filter(Boolean).length, 1);
    const winner = results[0] ? lease : other;
    assert.deepEqual(await second.lookup(owner), winner);
    assert.equal(await first.claim(owner, winner), false);
    assert.equal(
      await client.get(prefix + ':' + owner),
      JSON.stringify(winner),
    );
    const nextOwner = randomBytes(32).toString('hex');
    assert.equal(await second.claim(nextOwner, other), true);
    assert.equal(await first.release(owner, winner), true);
    assert.equal(await second.release(owner, winner), false);
    assert.equal(await first.lookup(owner), null);
    assert.deepEqual(await first.lookup(nextOwner), other);
    assert.equal(await first.release(nextOwner, other), true);
  },
);

test(
  'Redis expires abandoned connections and fences late renewals or closes',
  redisOptions,
  async (t) => {
    const prefix = 'sphinx:test:' + randomUUID();
    const client = await connect(t);
    const key = prefix + ':' + owner;
    const old = createRegistry(client, { prefix, ttlMs: 150 });
    const current = createRegistry(client, { prefix, ttlMs: 5000 });
    assert.equal(await old.claim(owner, lease), true);
    await delay(220);
    assert.equal(await old.lookup(owner), null);
    assert.equal(await old.renew(owner, lease), false);
    const fresh = { node: lease.node, id: randomUUID() };
    assert.equal(await current.claim(owner, fresh), true);
    for (const stale of [lease, { ...fresh, node: 'another-node' }]) {
      assert.equal(await old.renew(owner, stale), false);
      assert.equal(await old.release(owner, stale), false);
    }
    assert.deepEqual(await current.lookup(owner), fresh);
    assert.ok((await client.pTTL(key)) > 1000);
    await client.pExpire(key, 1000);
    assert.equal(await current.renew(owner, fresh), true);
    assert.ok((await client.pTTL(key)) > 1000);
    assert.equal(await current.release(owner, fresh), true);
  },
);

test(
  'Redis ignores invalid stored routes and leaves them untouched',
  redisOptions,
  async (t) => {
    const prefix = 'sphinx:test:' + randomUUID();
    const client = await connect(t);
    const registry = createRegistry(client, { prefix });
    const key = prefix + ':' + owner;
    const forged = JSON.stringify({ ...lease, node: 'other.example' });
    await client.set(key, forged, { expiration: { type: 'PX', value: 5000 } });
    await assert.rejects(registry.lookup(owner), /Invalid .*lease/);
    assert.equal(await registry.claim(owner, lease), false);
    assert.equal(await registry.renew(owner, lease), false);
    assert.equal(await registry.release(owner, lease), false);
    assert.equal(await client.get(key), forged);
  },
);
