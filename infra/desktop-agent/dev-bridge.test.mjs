import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectorPath, destination } from './dev-bridge.mjs';
test('Only named TLS services can be reached through the dev proxy', () => {
  for (const host of ['accounts.google.com','oauth2.googleapis.com','cloudcode-pa.googleapis.com','registry.npmjs.org','files.pythonhosted.org'])
    assert.equal(destination(host+':443'), host);
  for (const other of ['example.com:443','accounts.google.com.fake:443','accounts.google.com@127.0.0.1:443','169.254.169.254:80','127.0.0.1:443','api:4000','accounts.google.com:80','user:pass@pypi.org:443'])
    assert.equal(destination(other), null);
});
test('Only exact collector routes and their HTTP methods are forwarded', () => {
  const base = '/internal/v1/attempts/11111111-1111-4111-8111-111111111111/';
  assert.ok(collectorPath('POST', base+'heartbeat'));
  assert.ok(collectorPath('GET', base+'restore'));
  for (const suffix of ['restore', 'heartbeat?secret=x', 'heartbeat/', '../api', 'event-batches%2f..', 'unknown'])
    assert.equal(collectorPath('POST', base+suffix),false);
  assert.equal(collectorPath('GET','/api/health/ready'),false);
});
