// This is a loopback-only CI harness. It never starts a CLI or Linux workspace.
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createClient } from 'redis';
import { WebSocket } from 'ws';
import { createRelayFixture } from './relay-fixture.mjs';
import { createRegistry } from './relay-registry.mjs';
import { signAgent } from './relay-wire.mjs';

const BATCH = 16;
const started = performance.now();
const elapsed = () => Math.round(performance.now() - started);
const counts = { nodes: 0, attached: 0, echoed: 0, attachMs: 0, echoMs: 0 };
function requireTest(condition) {
  if (!condition) throw new Error('Relay load check failed');
}

function settings() {
  const userCount = Number(process.env.SPHINX_LOAD_USERS ?? 1000);
  const nodeCount = Number(process.env.SPHINX_LOAD_NODES ?? 12);
  const isolated =
    process.platform === 'linux' && process.env.GITHUB_ACTIONS === 'true';
  requireTest(
    Number.isSafeInteger(userCount) &&
      userCount >= 1 &&
      userCount <= (isolated ? 1000 : 20),
  );
  requireTest(
    Number.isSafeInteger(nodeCount) &&
      nodeCount >= 2 &&
      nodeCount <= 26 &&
      userCount <= nodeCount * 256,
  );
  requireTest(process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0');
  const url = URL.parse(process.env.SPHINX_TEST_REDIS_URL ?? '');
  requireTest(
    url?.protocol === 'redis:' &&
      url.hostname === '127.0.0.1' &&
      url.port !== '0' &&
      !url.search &&
      !url.hash &&
      /^\/?\d*$/.test(url.pathname),
  );
  const redis = createClient({
    socket: {
      host: '127.0.0.1',
      port: Number(url.port || 6379),
      reconnectStrategy: false,
      connectTimeout: 5000,
      socketTimeout: 15000,
    },
    username: decodeURIComponent(url.username) || undefined,
    password: decodeURIComponent(url.password) || undefined,
    database: Number(url.pathname.slice(1)),
    disableOfflineQueue: true,
    pingInterval: 5000,
  });
  return { userCount, nodeCount, redis };
}

function token(user) {
  const body = Buffer.from(
    JSON.stringify({
      v: 1,
      sub: user.owner,
      aud: 'terminal',
      provider: 'codex',
      mode: 'chat',
      problem: randomUUID(),
      jti: randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 30,
    }),
  ).toString('base64url');
  return (
    body + '.' + createHmac('sha256', user.key).update(body).digest('base64url')
  );
}

async function run() {
  const { nodeCount, userCount, redis } = settings();
  const registry = createRegistry(redis, {
    prefix: 'sphinx:load:' + randomUUID(),
  });
  const cleanup = [];
  const sockets = new Set();
  const stop = new AbortController();
  const abort = () => stop.abort();
  const deadline = () =>
    AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]);
  const nextFrame = async (socket) => {
    const [data, binary] = await once(socket, 'message', {
      signal: deadline(),
    });
    requireTest(!binary);
    return data.toString();
  };
  function connect(url, ca, origin) {
    const target = new URL(url);
    requireTest(
      target.protocol === 'wss:' &&
        target.hostname === '127.0.0.1' &&
        target.port,
    );
    const socket = new WebSocket(target, {
      ca,
      origin,
      handshakeTimeout: 5000,
      rejectUnauthorized: true,
      followRedirects: false,
      perMessageDeflate: false,
      maxPayload: 8192,
    });
    sockets.add(socket);
    socket.on('error', abort);
    socket.once('close', abort);
    return socket;
  }

  async function attach(env, user, index) {
    const agentNode = env.nodes[index % nodeCount];
    const browserNode = env.nodes[(index + 1) % nodeCount];
    const agent = connect(agentNode.agentOrigin + '/agent', env.ca);
    const { type, nonce } = JSON.parse(await nextFrame(agent));
    requireTest(type === 'challenge');
    agent.send(
      JSON.stringify({
        type: 'register',
        owner: user.owner,
        proof: signAgent(user.key, user.owner, nonce),
      }),
    );
    requireTest(JSON.parse(await nextFrame(agent)).type === 'ready');
    const browser = connect(
      browserNode.publicOrigin.replace('https:', 'wss:') + '/terminal',
      env.ca,
      env.site,
    );
    await once(browser, 'open', { signal: deadline() });
    const ticket = token(user);
    browser.send(JSON.stringify({ ticket, cols: 80, rows: 25 }));
    const open = JSON.parse(await nextFrame(agent));
    requireTest(
      open.type === 'open' &&
        JSON.parse(Buffer.from(open.data, 'base64').toString()).ticket ===
          ticket,
    );
    counts.attached++;
    return async () => {
      // Verify both directions. A reply alone could hide cross-wired connections.
      const text = randomUUID();
      browser.send(JSON.stringify({ type: 'input', data: text }));
      const frame = JSON.parse(await nextFrame(agent));
      requireTest(frame.type === 'input' && frame.id === open.id);
      const input = JSON.parse(Buffer.from(frame.data, 'base64').toString());
      requireTest(input.type === 'input' && input.data === text);
      agent.send(
        JSON.stringify({
          type: 'output',
          id: open.id,
          data: Buffer.from(input.data).toString('base64'),
        }),
      );
      requireTest((await nextFrame(browser)) === text);
      counts.echoed++;
    };
  }
  redis.on('error', abort);
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  try {
    await redis.connect();
    const env = await createRelayFixture(
      { after: (fn) => cleanup.push(fn) },
      { nodeCount, userCount, registry },
    );
    counts.nodes = env.nodes.length;
    function verifyConnections() {
      stop.signal.throwIfAborted();
      const totals = { agents: 0, browsers: 0, peers: 0 };
      for (const node of env.nodes) {
        const stats = node.stats();
        for (const kind of Object.keys(totals)) totals[kind] += stats[kind];
      }
      requireTest(Object.values(totals).every((count) => count === userCount));
    }
    const exchanges = [];
    const before = elapsed();
    for (let i = 0; i < userCount; i += BATCH) {
      stop.signal.throwIfAborted();
      const batch = env.users.slice(i, i + BATCH);
      exchanges.push(
        ...(await Promise.all(
          batch.map((user, j) => attach(env, user, i + j)),
        )),
      );
    }
    counts.attachMs = elapsed() - before;
    verifyConnections();
    const attached = elapsed();
    await Promise.all(exchanges.map((exchange) => exchange()));
    counts.echoMs = elapsed() - attached;
    verifyConnections();
    requireTest(counts.attached === userCount && counts.echoed === userCount);
  } finally {
    abort();
    process.off('SIGINT', abort);
    process.off('SIGTERM', abort);
    for (const socket of sockets) socket.terminate();
    const result = await Promise.allSettled(cleanup.map((close) => close()));
    if (redis.isOpen) redis.destroy();
    requireTest(result.every((outcome) => outcome.status === 'fulfilled'));
  }
}

if (import.meta.main) {
  // Keep per-connection relay events and raw failure data out of CI output.
  const info = console.info;
  console.info = () => {};
  try {
    await run();
  } catch {
    process.exitCode = 1;
  } finally {
    console.info = info;
    console.log(JSON.stringify({ ...counts, totalMs: elapsed() }));
  }
}
