import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelay } from './relay.mjs';

// Use an extension file rather than req -addext for macOS LibreSSL.
function certificates(nodes) {
  const cwd = mkdtempSync(join(tmpdir(), 'sphinx-relay-'));
  function openssl(...args) {
    execFileSync('openssl', args, { cwd, timeout: 10_000, stdio: 'pipe' });
  }
  function read(name) {
    return readFileSync(join(cwd, name));
  }
  function generateKey(name) {
    openssl(
      'ecparam',
      '-name',
      'prime256v1',
      '-genkey',
      '-noout',
      '-out',
      name,
    );
  }
  try {
    writeFileSync(
      join(cwd, 'tls.cnf'),
      `
[req]
distinguished_name = dn
[dn]
CN = Sphinx test
[ca]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
[server]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = IP:127.0.0.1
[peer]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = serverAuth,clientAuth
subjectAltName = IP:127.0.0.1
`,
    );
    generateKey('ca.key');
    openssl(
      'req',
      '-new',
      '-x509',
      '-config',
      'tls.cnf',
      '-extensions',
      'ca',
      '-key',
      'ca.key',
      '-subj',
      '/CN=Sphinx temporary test CA',
      '-sha256',
      '-days',
      '1',
      '-out',
      'ca.pem',
    );
    const ca = read('ca.pem');
    function issue(name, usage, serial) {
      generateKey(name + '.key');
      openssl(
        'req',
        '-new',
        '-config',
        'tls.cnf',
        '-key',
        name + '.key',
        '-subj',
        '/CN=' + name,
        '-out',
        name + '.csr',
      );
      openssl(
        'x509',
        '-req',
        '-in',
        name + '.csr',
        '-CA',
        'ca.pem',
        '-CAkey',
        'ca.key',
        '-set_serial',
        String(serial),
        '-sha256',
        '-days',
        '1',
        '-extfile',
        'tls.cnf',
        '-extensions',
        usage,
        '-out',
        name + '.pem',
      );
      return { key: read(name + '.key'), cert: read(name + '.pem') };
    }
    return {
      ca,
      publicTls: issue('public', 'server', 1),
      agentTls: issue('agent', 'server', 2),
      peers: Object.fromEntries(
        nodes.map((node, index) => [
          node,
          { ...issue(node, 'peer', index + 3), ca },
        ]),
      ),
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function memoryRegistry() {
  const leases = new Map();
  function lookup(owner) {
    const entry = leases.get(owner);
    if (!entry || entry.expiresAt <= Date.now()) {
      leases.delete(owner);
      return null;
    }
    return { ...entry.lease };
  }
  function matches(owner, lease) {
    const current = lookup(owner);
    return (
      current !== null && current.node === lease.node && current.id === lease.id
    );
  }
  function remember(owner, lease) {
    leases.set(owner, { lease: { ...lease }, expiresAt: Date.now() + 30_000 });
    return true;
  }
  return {
    async claim(owner, lease) {
      return !lookup(owner) && remember(owner, lease);
    },
    async renew(owner, lease) {
      return matches(owner, lease) && remember(owner, lease);
    },
    async release(owner, lease) {
      return matches(owner, lease) && leases.delete(owner);
    },
    async lookup(owner) {
      return lookup(owner);
    },
  };
}

async function listen(server, protocol) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return protocol + '://127.0.0.1:' + server.address().port;
}

export async function createRelayFixture(t, options = {}) {
  const { nodeCount = 2, userCount = 2 } = options;
  if (
    !Number.isInteger(nodeCount) ||
    nodeCount < 2 ||
    nodeCount > 26 ||
    !Number.isInteger(userCount) ||
    userCount < 1 ||
    userCount > 1000
  ) {
    throw new RangeError('Invalid relay fixture count');
  }
  const names = Array.from(
    { length: nodeCount },
    (_, index) => 'relay-' + String.fromCharCode(97 + index),
  );
  const tls = certificates(names);
  const site = 'https://test.invalid';
  const peers = {};
  const registry = options.registry ?? memoryRegistry();
  const bindings = {};
  const users = Array.from({ length: userCount }, () => {
    const id = randomUUID();
    const key = randomBytes(32).toString('hex');
    const owner = createHash('sha256')
      .update('sphinx:desktop:' + id)
      .digest('hex');
    bindings[id] = { key, providers: ['codex'] };
    return { owner, key };
  });

  async function start(node) {
    const relay = createRelay({
      node,
      site,
      bindings,
      peers,
      registry,
      publicTls: tls.publicTls,
      agentTls: tls.agentTls,
      peerTls: tls.peers[node],
      isReady: () => true,
    });
    let closing;
    function close() {
      closing ??= relay.close();
      return closing;
    }
    t.after(close);
    const publicOrigin = await listen(relay.publicServer, 'https');
    const agentOrigin = await listen(relay.agentServer, 'wss');
    const peerOrigin = await listen(relay.peerServer, 'https');
    peers[node] = peerOrigin;
    return {
      publicOrigin,
      agentOrigin,
      peerOrigin,
      close,
      drain: relay.drain,
      stats: relay.stats,
    };
  }

  const nodes = [];
  for (const name of names) nodes.push(await start(name));
  return { site, ca: tls.ca, a: nodes[0], b: nodes[1], nodes, users, registry };
}
