import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import { createClient } from 'redis';
import { hasFields, PROVIDERS } from './protocol.mjs';
import { startMetrics } from './relay-metrics.mjs';
import { createRegistry } from './relay-registry.mjs';

const NODE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function requireSetting(valid, name) {
  if (!valid) {
    throw new Error('Invalid ' + name);
  }
}

function parseMap(text, name) {
  let entries;
  try {
    entries = JSON.parse(text);
  } catch {
    // JSON syntax errors can contain a fragment of the signing key.
    throw new Error('Invalid ' + name);
  }
  requireSetting(
    entries && typeof entries === 'object' && !Array.isArray(entries),
    name,
  );
  return entries;
}

function parseBindings(text, setting, maximum) {
  const bindings = parseMap(text, setting);
  const keys = new Set();
  for (const [user, binding] of Object.entries(bindings)) {
    requireSetting(
      UUID.test(user) && hasFields(binding, ['key', 'providers']),
      setting,
    );
    const { key, providers } = binding;
    requireSetting(
      typeof key === 'string' &&
        key.length >= 32 &&
        key.trim() === key &&
        !keys.has(key) &&
        Array.isArray(providers) &&
        providers.length >= 1 &&
        providers.length <= 3 &&
        providers.every((name) => PROVIDERS.includes(name)),
      setting,
    );
    keys.add(key);
  }
  requireSetting(keys.size >= 1 && keys.size <= maximum, setting);
  return bindings;
}

function isValidHost(hostname) {
  return (
    isIP(hostname.replace(/^\[(.*)\]$/, '$1')) ||
    (hostname.length <= 253 &&
      hostname.split('.').every((label) => NODE.test(label)))
  );
}

function isOrigin(value) {
  const origin = typeof value === 'string' && URL.parse(value);
  return (
    origin?.protocol === 'https:' &&
    origin.origin === value &&
    origin.port !== '0' &&
    isValidHost(origin.hostname)
  );
}

function loadPort(value) {
  const port = Number(value);
  requireSetting(
    /^[1-9][0-9]{3,4}$/.test(value) && port >= 1024 && port <= 65535,
    'relay port',
  );
  return port;
}

export function readRelayConfig(env, read = readFileSync) {
  const node = env.SPHINX_RELAY_NODE;
  const site = env.SPHINX_SITE;
  requireSetting(
    typeof node === 'string' && NODE.test(node),
    'SPHINX_RELAY_NODE',
  );
  requireSetting(isOrigin(site), 'SPHINX_SITE');
  requireSetting(env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'TLS verification');
  const rosterFile = env.SPHINX_RELAY_ROSTER_FILE;
  requireSetting(
    rosterFile === undefined || env.SPHINX_DESKTOP_BINDINGS === undefined,
    'SPHINX_RELAY_ROSTER_FILE',
  );
  const bindings =
    rosterFile === undefined
      ? parseBindings(env.SPHINX_DESKTOP_BINDINGS, 'SPHINX_DESKTOP_BINDINGS', 3)
      : parseBindings(
          file('SPHINX_RELAY_ROSTER_FILE').toString('utf8'),
          'SPHINX_RELAY_ROSTER_FILE',
          1000,
        );

  const peerSuffix = env.SPHINX_RELAY_PEER_SUFFIX;
  if (peerSuffix !== undefined) {
    requireSetting(
      env.SPHINX_RELAY_PEERS === undefined &&
        typeof peerSuffix === 'string' &&
        peerSuffix.length <= 189 &&
        peerSuffix.includes('.') &&
        !isIP(peerSuffix) &&
        peerSuffix.split('.').every((label) => NODE.test(label)),
      'SPHINX_RELAY_PEER_SUFFIX',
    );
  }
  const peers = parseMap(env.SPHINX_RELAY_PEERS ?? '{}', 'SPHINX_RELAY_PEERS');
  const origins = new Set();
  for (const [name, origin] of Object.entries(peers)) {
    requireSetting(
      NODE.test(name) &&
        name !== node &&
        isOrigin(origin) &&
        !origins.has(origin),
      'SPHINX_RELAY_PEERS',
    );
    origins.add(origin);
  }
  const ports = {
    publicServer: loadPort(env.SPHINX_RELAY_PUBLIC_PORT ?? '8444'),
    agentServer: loadPort(env.SPHINX_RELAY_AGENT_PORT ?? '8443'),
    peerServer: loadPort(env.SPHINX_RELAY_PEER_PORT ?? '9443'),
  };
  requireSetting(new Set(Object.values(ports)).size === 3, 'relay ports');

  function file(name) {
    const path = env[name];
    requireSetting(typeof path === 'string' && isAbsolute(path), name);
    const contents = read(path);
    requireSetting(contents.length > 0, name);
    return contents;
  }
  function tls(name) {
    return {
      cert: file(`SPHINX_RELAY_${name}_CERT_FILE`),
      key: file(`SPHINX_RELAY_${name}_KEY_FILE`),
    };
  }

  const url = env.SPHINX_REDIS_URL;
  const parsed = typeof url === 'string' && URL.parse(url);
  requireSetting(
    parsed?.protocol === 'rediss:' &&
      isValidHost(parsed.hostname) &&
      parsed.port !== '0' &&
      !/[\s?#]/.test(url) &&
      /^\/?\d*$/.test(parsed.pathname),
    'SPHINX_REDIS_URL',
  );
  return {
    node,
    site,
    bindings,
    peers,
    peerSuffix,
    ports,
    publicTls: tls('PUBLIC'),
    agentTls: tls('AGENT'),
    peerTls: { ...tls('PEER'), ca: file('SPHINX_RELAY_PEER_CA_FILE') },
    redis: {
      url,
      disableOfflineQueue: true,
      pingInterval: 5000,
      socket: {
        tls: true,
        rejectUnauthorized: true,
        connectTimeout: 5000,
        socketTimeout: 10_000,
        ...(isIP(parsed.hostname.replace(/^\[(.*)\]$/, '$1'))
          ? {}
          : { servername: parsed.hostname }),
        ...(env.SPHINX_REDIS_CA_FILE === undefined
          ? {}
          : { ca: file('SPHINX_REDIS_CA_FILE') }),
      },
    },
  };
}

async function closeRedis(client) {
  if (!client.isOpen) {
    return;
  }
  if (!client.isReady) {
    client.destroy();
    return;
  }
  const deadline = setTimeout(() => client.destroy(), 5000);
  try {
    await client.close();
  } finally {
    clearTimeout(deadline);
  }
}

export async function serveRelay(
  { ports, ...config },
  client,
  createRelay,
  signals = process,
) {
  const stopped = Promise.withResolvers();
  const stop = () => stopped.resolve(false);
  const fail = () => stopped.reject(new Error('Relay listener failed'));
  let unavailable = false;
  client.on('error', () => {
    if (!unavailable) {
      console.error('Relay Redis unavailable');
      unavailable = true;
    }
  });
  client.on('ready', () => {
    unavailable = false;
  });
  let relay;
  let stopMetrics;
  let draining = false;
  function drain() {
    if (draining) return;
    draining = true;
    relay?.drain();
  }
  signals.once('SIGTERM', stop);
  signals.once('SIGINT', stop);
  signals.on('SIGUSR2', drain);
  try {
    if (
      !(await Promise.race([
        client.connect().then(() => true),
        stopped.promise,
      ]))
    ) {
      return;
    }
    relay = createRelay({
      ...config,
      registry: createRegistry(client),
      isReady: () => client.isReady,
    });
    if (draining) relay.drain();
    stopMetrics = startMetrics(relay, process.env.SPHINX_RELAY_ASG);
    for (const [name, port] of Object.entries(ports)) {
      const server = relay[name];
      server.on('error', fail);
      server.listen(port, '0.0.0.0');
    }
    await stopped.promise;
  } finally {
    signals.off('SIGTERM', stop);
    signals.off('SIGINT', stop);
    signals.off('SIGUSR2', drain);
    stopMetrics?.();
    try {
      // Keep Redis alive until the relay has released its own leases.
      await relay?.close();
    } finally {
      await closeRedis(client);
    }
  }
}

if (import.meta.main) {
  try {
    const { redis, ...config } = readRelayConfig(process.env);
    delete process.env.SPHINX_REDIS_URL;
    delete process.env.SPHINX_DESKTOP_BINDINGS;
    const { createRelay } = await import('./relay.mjs');
    await serveRelay(config, createClient(redis), createRelay);
  } catch {
    // Redis, JSON and TLS errors may include credentials or file contents.
    console.error('Relay startup or shutdown failed');
    process.exitCode = 1;
  }
}
