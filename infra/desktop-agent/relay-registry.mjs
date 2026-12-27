import { hasFields } from './protocol.mjs';

const PREFIX = /^[a-zA-Z0-9_-]+(?::[a-zA-Z0-9_-]+)*$/;
const OWNER = /^[a-f0-9]{64}$/;
const NODE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const LEASE_ID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// Check both node and connection ID in the same operation as the mutation.
// A delayed close or heartbeat must never affect a replacement connection.
const RENEW = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
`;
const RELEASE = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  return redis.call('DEL', KEYS[1])
`;

function encodeLease(lease) {
  if (!hasFields(lease, ['node', 'id'])) {
    throw new TypeError('Invalid relay lease');
  }
  const { node, id } = lease;
  if (
    typeof node !== 'string' ||
    !NODE.test(node) ||
    typeof id !== 'string' ||
    !LEASE_ID.test(id)
  ) {
    throw new TypeError('Invalid relay lease');
  }
  return JSON.stringify({ node, id });
}

function decodeLease(value) {
  if (typeof value !== 'string' || value.length > 128) {
    throw new TypeError('Invalid stored relay lease');
  }
  let lease;
  try {
    lease = JSON.parse(value);
  } catch {
    // Do not include the untrusted Redis value in a parser error.
    throw new TypeError('Invalid stored relay lease');
  }
  if (encodeLease(lease) !== value) {
    throw new TypeError('Invalid stored relay lease');
  }
  return lease;
}

export function createRegistry(
  client,
  { prefix = 'sphinx:relay:v1', ttlMs = 30_000 } = {},
) {
  if (
    !['get', 'set', 'eval'].every(
      (name) => typeof client?.[name] === 'function',
    )
  ) {
    throw new TypeError('Invalid Redis client');
  }
  if (
    typeof prefix !== 'string' ||
    prefix.length > 128 ||
    !PREFIX.test(prefix)
  ) {
    throw new TypeError('Invalid relay key prefix');
  }
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 100) {
    throw new RangeError('Invalid relay lease TTL');
  }

  function keyFor(owner) {
    if (typeof owner !== 'string' || !OWNER.test(owner)) {
      throw new TypeError('Invalid relay owner');
    }
    return `${prefix}:${owner}`;
  }

  return {
    async claim(owner, lease) {
      const result = await client.set(keyFor(owner), encodeLease(lease), {
        condition: 'NX',
        expiration: { type: 'PX', value: ttlMs },
      });
      return result === 'OK';
    },
    async renew(owner, lease) {
      const result = await client.eval(RENEW, {
        keys: [keyFor(owner)],
        arguments: [encodeLease(lease), String(ttlMs)],
      });
      return result === 1;
    },
    async release(owner, lease) {
      const result = await client.eval(RELEASE, {
        keys: [keyFor(owner)],
        arguments: [encodeLease(lease)],
      });
      return result === 1;
    },
    async lookup(owner) {
      const value = await client.get(keyFor(owner));
      return value === null ? null : decodeLease(value);
    },
  };
}
