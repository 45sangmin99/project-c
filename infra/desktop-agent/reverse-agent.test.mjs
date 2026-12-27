import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { connectAgent, keepConnected } from './reverse-agent.mjs';

test('refuses invalid relay destinations and Unix paths before connecting', () => {
  const config = {
    origin: 'wss://relay.invalid:8443',
    site: 'https://site.invalid',
    key: 'x'.repeat(32),
    owner: 'a'.repeat(64),
    socketPath: '/tmp/gateway.sock',
  };
  for (const change of [
    { origin: 'ws://relay.invalid' },
    { origin: 'wss://relay.invalid/agent' },
    { origin: 'wss://user@relay.invalid' },
    { origin: 'wss://relay.invalid:0' },
    { site: 'https://site.invalid/path' },
    { key: 'short' },
    { key: config.key + ' ' },
    { owner: [config.owner] },
    { ca: Buffer.alloc(0) },
    { socketPath: 'gateway.sock' },
    { socketPath: '/tmp/../gateway.sock' },
    { socketPath: '/tmp/gateway.sock:/other' },
    { socketPath: '/tmp/gateway.sock?path=other' },
    { socketPath: '/tmp/' + 'a'.repeat(108) },
  ]) {
    assert.throws(
      () => connectAgent({ ...config, ...change }),
      /Rejected relay request/,
    );
  }
});

function simulate(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(Math, 'random', () => 0);
  const attempts = [];
  let ready = 0;
  const stop = keepConnected(
    {
      onReady: () => {
        ready += 1;
      },
    },
    ({ onReady }) => {
      const socket = Object.assign(new EventEmitter(), {
        onReady,
        closed: false,
        terminate() {
          assert.equal(this.closed, false);
          this.closed = true;
          this.emit('close');
        },
      });
      attempts.push(socket);
      return socket;
    },
  );
  t.after(stop);
  return {
    attempts,
    stop,
    countReady: () => ready,
    tick: (ms) => t.mock.timers.tick(ms),
  };
}

test('a flapping connection backs off until a stable registration', (t) => {
  const { attempts, stop, countReady, tick } = simulate(t);
  for (const wait of [500, 1000, 2000, 4000, 8000, 15000, 15000]) {
    const before = attempts.length;
    const current = attempts.at(-1);
    current.onReady();
    current.emit('close');
    tick(wait - 1);
    assert.equal(attempts.length, before);
    tick(1);
    assert.equal(attempts.length, before + 1);
  }
  const current = attempts.at(-1);
  current.onReady();
  assert.equal(countReady(), attempts.length);
  tick(30_000);
  current.emit('close');
  tick(500);
  assert.notEqual(attempts.at(-1), current);
  stop();
  stop();
  assert.equal(attempts.at(-1).closed, true);
  tick(60_000);
  assert.equal(attempts.length, 9);
});

test('shutdown cancels a pending retry even after handshake failure', (t) => {
  const { attempts, stop, tick, countReady } = simulate(t);
  attempts[0].emit('close');
  stop();
  tick(60_000);
  assert.equal(countReady(), 0);
  assert.equal(attempts.length, 1);
});
