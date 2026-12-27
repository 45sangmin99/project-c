import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:https';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createRelayFixture } from './relay-fixture.mjs';
import { createRelay } from './relay.mjs';
import { FILE_LIMIT, send, signAgent } from './relay-wire.mjs';

function status(
  fixture,
  { path = '/files', method = 'POST', headers = {} } = {},
) {
  return new Promise((resolve, reject) => {
    const req = request(
      fixture.a.publicOrigin + path,
      {
        ca: fixture.ca,
        agent: false,
        method,
        headers: {
          Origin: fixture.site,
          Authorization: 'Bearer invalid',
          'Content-Type': 'application/json',
          ...headers,
        },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.once('error', reject);
    req.end();
  });
}

test('distinguishes malformed file operations without disclosing request data', async (t) => {
  const state = await createRelayFixture(t);
  assert.equal(await status(state, { path: '/health', method: 'GET' }), 200);
  assert.equal(await status(state, { path: '/missing' }), 404);
  assert.equal(await status(state, { method: 'GET' }), 405);
  assert.equal(
    await status(state, { headers: { 'Content-Type': 'text/plain' } }),
    415,
  );
  assert.equal(
    await status(state, { headers: { 'Content-Length': FILE_LIMIT + 1 } }),
    413,
  );
  assert.equal(await status(state), 403);
});

test('a late Redis claim releases its exact lease on shutdown', async (t) => {
  const entered = Promise.withResolvers();
  const claim = Promise.withResolvers();
  const releases = [];
  const registry = {
    async claim(owner, lease) {
      entered.resolve({ owner, lease });
      return claim.promise;
    },
    async release(owner, lease) {
      releases.push({ owner, lease });
      return true;
    },
  };
  const {
    a,
    ca,
    users: [user],
  } = await createRelayFixture(t, { registry });
  const client = new WebSocket(a.agentOrigin + '/agent', { ca });
  t.after(() => client.terminate());
  const [challenge] = await once(client, 'message', {
    signal: AbortSignal.timeout(3000),
  });
  const { nonce } = JSON.parse(challenge.toString());
  client.send(
    JSON.stringify({
      type: 'register',
      owner: user.owner,
      proof: signAgent(user.key, user.owner, nonce),
    }),
  );
  const lease = await entered.promise;
  const closed = once(client, 'close');
  const shutdown = a.close();
  await closed;
  claim.resolve(true);
  await shutdown;
  assert.deepEqual(releases, [lease]);
});

test('backpressure disconnects a slow recipient before sending more bytes', () => {
  const socket = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 2,
    terminate() {
      this.readyState = WebSocket.CLOSED;
    },
    send() {
      assert.fail('overflow');
    },
  };
  assert.equal(send(socket, '가', 4), false);
  assert.equal(socket.readyState, WebSocket.CLOSED);
});

test('peer discovery rejects ambiguous suffixes and mixing a static peer map', () => {
  const config = { node: 'relay-a', peerTls: { ca: 'non-empty' } };
  for (const peerSuffix of [
    '',
    'internal',
    'relay..internal',
    'a/relay.internal',
    '127.0.0.1',
    '*.internal',
    'relay.internal:9443',
  ]) {
    assert.throws(
      () => createRelay({ ...config, peerSuffix }),
      /Rejected relay/,
    );
  }
  assert.throws(
    () =>
      createRelay({
        ...config,
        peerSuffix: 'relay.internal',
        peers: { 'relay-b': 'https://relay-b.internal' },
      }),
    /Rejected relay/,
  );
});

test('draining rejects ingress but continues forwarding to registered agents over mTLS', async (t) => {
  const fixture = await createRelayFixture(t);
  const {
    a,
    b,
    ca,
    site,
    users: [user],
  } = fixture;
  const agent = new WebSocket(a.agentOrigin + '/agent', { ca });
  const signal = AbortSignal.timeout(5000);
  t.after(() => agent.terminate());
  const [challenge] = await once(agent, 'message', { signal });
  const { nonce } = JSON.parse(challenge.toString());
  agent.send(
    JSON.stringify({
      type: 'register',
      owner: user.owner,
      proof: signAgent(user.key, user.owner, nonce),
    }),
  );
  const [registered] = await once(agent, 'message', { signal });
  assert.equal(JSON.parse(registered.toString()).type, 'ready');
  assert.deepEqual(a.stats(), { agents: 1, browsers: 0, peers: 0 });
  a.drain();
  assert.equal(await status(fixture, { method: 'GET', path: '/health' }), 503);
  assert.equal(await status(fixture), 503);

  const { createHmac, randomUUID } = await import('node:crypto');
  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      sub: user.owner,
      aud: 'terminal',
      problem: randomUUID(),
      provider: 'codex',
      mode: 'chat',
      jti: randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 30,
    }),
  ).toString('base64url');
  const ticket =
    payload +
    '.' +
    createHmac('sha256', user.key).update(payload).digest('base64url');
  const browser = new WebSocket(
    b.publicOrigin.replace('https:', 'wss:') + '/terminal',
    { ca, origin: site },
  );
  t.after(() => browser.terminate());
  await once(browser, 'open', { signal });
  browser.send(JSON.stringify({ ticket, cols: 80, rows: 20 }));
  const [open] = await once(agent, 'message', { signal });
  const frame = JSON.parse(open.toString());
  assert.equal(frame.type, 'open');
  assert.deepEqual(a.stats(), { agents: 1, browsers: 0, peers: 1 });
  assert.deepEqual(b.stats(), { agents: 0, browsers: 1, peers: 0 });
  b.drain();
  agent.send(
    JSON.stringify({
      type: 'output',
      id: frame.id,
      data: Buffer.from('ready').toString('base64'),
    }),
  );
  const [output] = await once(browser, 'message', { signal });
  assert.equal(output.toString(), 'ready');
  browser.close(1000);
  const [end] = await once(agent, 'message', { signal });
  assert.equal(JSON.parse(end.toString()).type, 'close');
  await a.close();
  assert.equal(await fixture.registry.lookup(user.owner), null);
});
