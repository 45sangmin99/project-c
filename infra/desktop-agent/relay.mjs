import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:https';
import { isIP } from 'node:net';
import { checkServerIdentity } from 'node:tls';
import { WebSocket, WebSocketServer } from 'ws';
import {
  hasFields,
  isSession,
  isSize,
  MAX_BUFFER,
  MAX_FRAME,
} from './protocol.mjs';
import {
  BodyTooLarge,
  check,
  closeCode,
  FILE_LIMIT,
  matches,
  postFiles,
  readBody,
  send,
  signAgent,
  WIRE_LIMIT,
} from './relay-wire.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const protocol = { perMessageDeflate: false, noServer: true };
const HANDSHAKE_MS = 5000;
const REGISTRY_MS = 2000;
const LEASE_MS = 22000; // shorter than the registry's 30-second TTL
const MAX_PENDING = 16;
const EMPTY = Buffer.alloc(0);
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// Only fixed labels and sanitized status codes. Never forward input or exceptions.
function log(event, kind, route, code) {
  console.info(
    JSON.stringify({ service: 'sphinx-relay', event, kind, route, code }),
  );
}

async function bounded(task, ms = REGISTRY_MS) {
  let timer;
  try {
    return await Promise.race([
      task,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Relay deadline exceeded')),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function readOwner(directory, ticket, audience, body) {
  check(
    typeof ticket === 'string' && /^[\w-]{1,2048}\.[\w-]{43}$/.test(ticket),
  );
  const [encoded, mac] = ticket.split('.');
  const claims = JSON.parse(Buffer.from(encoded, 'base64url').toString());
  const binding = directory.get(claims.sub);
  check(
    binding &&
      matches(
        mac,
        createHmac('sha256', binding.key).update(encoded).digest('base64url'),
      ),
  );
  const now = Math.floor(Date.now() / 1000);
  check(
    claims.v === 1 &&
      claims.aud === audience &&
      Number.isSafeInteger(claims.exp) &&
      now < claims.exp &&
      claims.exp <= now + 60 &&
      typeof claims.jti === 'string' &&
      UUID.test(claims.jti),
  );
  if (audience === 'files') check(claims.digest === hash(body));
  else check(isSession(claims) && binding.providers.includes(claims.provider));
  // The workspace gateway consumes each jti even across different relay nodes.
  return claims.sub;
}

function end(socket, code) {
  if (socket.readyState !== WebSocket.OPEN) return;
  socket.close(code);
  const timer = setTimeout(() => socket.terminate(), 1000);
  socket.once('close', () => clearTimeout(timer));
}

function keepAlive(socket) {
  let alive = true;
  socket.on('pong', () => {
    alive = true;
  });
  const interval = setInterval(() => {
    if (!alive || socket.readyState !== WebSocket.OPEN)
      return socket.terminate();
    alive = false;
    socket.ping();
  }, 20000);
  socket.once('close', () => clearInterval(interval));
}

function decode(data, limit) {
  check(typeof data === 'string' && data.length <= 4 * Math.ceil(limit / 3));
  const bytes = Buffer.from(data, 'base64');
  check(bytes.length <= limit && bytes.toString('base64') === data);
  return bytes;
}

function routeFrame(link, frame) {
  check(typeof frame.id === 'string' && UUID.test(frame.id));
  if (frame.id === link.file?.id) {
    check(frame.type === 'reply' && Number.isInteger(frame.status));
    link.file.done(frame.status, decode(frame.data, FILE_LIMIT));
  } else if (frame.id === link.browser?.id) {
    const client = link.browser.socket;
    if (frame.type === 'close') {
      link.browser = undefined;
      end(client, closeCode(frame.code));
    } else {
      check(frame.type === 'output');
      const output = decode(frame.data, MAX_BUFFER);
      if (!send(client, output.toString(), MAX_BUFFER)) link.browser?.detach();
    }
  }
}

function acceptAgent(
  socket,
  {
    directory,
    node,
    registry,
    agents,
    claims,
    track,
    ready,
    admitted,
    accepting,
  },
) {
  const nonce = randomBytes(32).toString('base64url');
  const lease = { node, id: randomUUID() };
  const deadline = setTimeout(() => socket.terminate(), HANDSHAKE_MS);
  let owner;
  let link;
  let pulse;
  let expires;
  let claiming = false;
  let pending = false;
  let alive = true;
  const release = () =>
    track(
      bounded(
        Promise.resolve().then(() => registry.release(owner, lease)),
      ).catch(() => log('release_failed', 'agent')),
    );
  socket.on('error', () => socket.terminate());
  socket.once('close', (code) => {
    clearTimeout(deadline);
    clearTimeout(expires);
    clearInterval(pulse);
    if (!link) return;
    if (agents.get(owner) === link) agents.delete(owner);
    if (link.browser) end(link.browser.socket, 1011);
    link.file?.done(502, EMPTY);
    log('disconnected', 'agent', undefined, closeCode(code));
    void release();
  });

  function expire() {
    if (socket.readyState !== WebSocket.OPEN) return;
    log('expired', 'agent');
    socket.terminate();
  }
  function arm(start) {
    // Count from command dispatch, never extend a lease by Redis latency.
    clearTimeout(expires);
    link.until = start + LEASE_MS;
    expires = setTimeout(expire, Math.max(0, link.until - performance.now()));
  }
  async function renew() {
    const start = performance.now();
    if (socket.readyState !== WebSocket.OPEN) return;
    if (!ready() || start >= link.until || pending || !alive) return expire();
    alive = false;
    pending = true;
    try {
      socket.ping();
      if (
        !(await bounded(registry.renew(owner, lease))) ||
        performance.now() >= link.until
      )
        return expire();
      if (socket.readyState === WebSocket.OPEN) arm(start);
    } catch {
      expire();
    } finally {
      pending = false;
    }
  }
  async function register() {
    const start = performance.now();
    const granted = await registry.claim(owner, lease);
    if (!granted) return end(socket, 1013);
    if (
      !accepting() ||
      socket.readyState !== WebSocket.OPEN ||
      performance.now() - start >= HANDSHAKE_MS
    ) {
      end(socket, 1011);
      return release();
    }
    clearTimeout(deadline);
    agents.get(owner)?.socket.terminate();
    link = { socket, lease };
    agents.set(owner, link);
    admitted();
    arm(start);
    pulse = setInterval(renew, 8000);
    if (send(socket, { type: 'ready' })) log('registered', 'agent');
  }

  socket.on('pong', () => {
    alive = true;
  });
  socket.on('message', (chunk, binary) => {
    try {
      check(!binary && socket.readyState === WebSocket.OPEN);
      if (link) {
        if (agents.get(owner) !== link) return expire();
        if (performance.now() >= link.until) return expire();
        return routeFrame(link, JSON.parse(chunk.toString()));
      }
      check(!claiming && accepting() && chunk.length < 512);
      const msg = JSON.parse(chunk.toString());
      check(
        hasFields(msg, ['type', 'owner', 'proof']) && msg.type === 'register',
      );
      owner = msg.owner;
      const binding = directory.get(owner);
      check(
        binding && matches(msg.proof, signAgent(binding.key, owner, nonce)),
      );
      if (claims.has(owner) || claims.size >= MAX_PENDING)
        return end(socket, 1013);
      claiming = true;
      claims.add(owner);
      // Limit unresolved claims independently of the socket cap. A delayed
      // success must still release its ID if the handshake already ended.
      track(
        register()
          .catch(() => end(socket, 1011))
          .finally(() => claims.delete(owner)),
      );
    } catch {
      end(socket, 1008);
    }
  });
  send(socket, { type: 'challenge', nonce });
}

function localFiles(link, ticket, body) {
  if (link.file || link.browser) return { status: 409, body: EMPTY };
  return new Promise((resolve) => {
    const id = randomUUID();
    const timer = setTimeout(() => {
      done(504, EMPTY);
      link.socket.terminate();
    }, 7000);
    function done(status, data) {
      if (link.file?.id !== id) return;
      clearTimeout(timer);
      link.file = undefined;
      resolve({ status, body: data });
    }
    link.file = { id, done };
    if (
      !send(link.socket, {
        type: 'files',
        id,
        ticket,
        data: body.toString('base64'),
      })
    )
      done(502, EMPTY);
  });
}

const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function validNodeCertificate(cert, suffix, self, expected) {
  const names = cert?.subjectaltname?.split(', ');
  if (names?.length !== 1) return false;
  return names.every((name) => {
    const label = name.slice(4).split('.')[0];
    const host = label + '.' + suffix;
    return (
      name === 'DNS:' + host &&
      DNS_LABEL.test(label) &&
      label !== self &&
      (!expected || host === expected)
    );
  });
}

export function createRelay({
  node,
  site,
  bindings,
  peers = {},
  peerSuffix,
  registry,
  publicTls,
  agentTls,
  peerTls,
  isReady,
}) {
  const dynamic = peerSuffix !== undefined;
  if (dynamic) {
    check(
      Object.keys(peers).length === 0 &&
        typeof peerSuffix === 'string' &&
        peerSuffix.length <= 189 &&
        peerSuffix.includes('.') &&
        !isIP(peerSuffix) &&
        peerSuffix.split('.').every((part) => DNS_LABEL.test(part)) &&
        typeof node === 'string' &&
        DNS_LABEL.test(node) &&
        peerTls?.ca?.length,
    );
  }
  const clientTls = {
    ...peerTls,
    rejectUnauthorized: true,
    checkServerIdentity(host, cert) {
      const error = checkServerIdentity(host, cert);
      if (error) return error;
      if (dynamic && !validNodeCertificate(cert, peerSuffix, node, host))
        return new Error('Untrusted relay peer');
    },
  };
  let draining = false;
  const agents = new Map();
  const directory = new Map(
    Object.entries(bindings).map(([user, binding]) => [
      hash('sphinx:desktop:' + user),
      binding,
    ]),
  );
  const browsers = new WebSocketServer({ ...protocol, maxPayload: MAX_FRAME });
  const connectors = new WebSocketServer({
    ...protocol,
    maxPayload: WIRE_LIMIT,
  });
  const tasks = new Set();
  const claims = new Set();
  const sockets = new Set();
  const outbound = new AbortController();
  let closing = false;
  const ready = () => !closing && isReady();
  function track(task) {
    tasks.add(task);
    const remove = () => tasks.delete(task);
    void task.then(remove, remove);
    return task;
  }
  async function locate(owner, internal) {
    if (!ready()) return null;
    const lease = await bounded(registry.lookup(owner));
    if (!lease || !ready()) return null;
    if (lease.node === node) {
      const link = agents.get(owner);
      return link?.lease.id === lease.id &&
        link.socket.readyState === WebSocket.OPEN &&
        performance.now() < link.until
        ? { link }
        : null;
    }
    if (
      internal ||
      typeof lease.node !== 'string' ||
      !DNS_LABEL.test(lease.node)
    )
      return null;
    if (dynamic) {
      if (Object.keys(peers).length !== 0) return null;
      return { peer: 'https://' + lease.node + '.' + peerSuffix + ':9443' };
    }
    if (!Object.hasOwn(peers, lease.node)) return null;
    const peer = peers[lease.node];
    const url = URL.parse(peer);
    if (url?.protocol !== 'https:' || url.origin !== peer || url.port === '0')
      return null;
    return { peer };
  }

  function terminal(client, internal, connected) {
    let first = true;
    let transmit;
    let disconnect;
    let buffered = 0;
    let route;
    const queue = [];
    const deadline = setTimeout(() => client.terminate(), HANDSHAKE_MS);
    client.on('error', () => client.terminate());
    client.once('close', (code) => {
      clearTimeout(deadline);
      disconnect?.();
      if (route) log('disconnected', 'terminal', route, closeCode(code));
    });
    function start(write) {
      clearTimeout(deadline);
      keepAlive(client);
      transmit = write;
      connected();
      log('connected', 'terminal', route);
      for (const input of queue) {
        if (!write(input)) {
          client.terminate();
          break;
        }
      }
      queue.length = 0;
    }
    async function attach(chunk) {
      let owner;
      try {
        check(chunk.length <= 4096);
        const frame = JSON.parse(chunk.toString());
        check(hasFields(frame, ['ticket', 'cols', 'rows']) && isSize(frame));
        owner = readOwner(directory, frame.ticket, 'terminal');
      } catch {
        return end(client, 1008);
      }
      const dest = await locate(owner, internal);
      if (!internal && draining) return end(client, 1013);
      if (client.readyState !== WebSocket.OPEN) return;
      if (!dest) return end(client, 1011);
      route = dest.link ? 'local' : 'peer';
      if (dest.link) {
        const { link } = dest;
        if (link.browser || link.file) return end(client, 1013);
        const id = randomUUID();
        disconnect = () => {
          if (link.browser?.id !== id) return;
          link.browser = undefined;
          send(link.socket, { type: 'close', id });
        };
        link.browser = { id, socket: client, detach: disconnect };
        if (
          !send(link.socket, {
            type: 'open',
            id,
            data: chunk.toString('base64'),
          })
        )
          return end(client, 1011);
        start(
          (data) =>
            performance.now() < link.until &&
            link.browser?.id === id &&
            send(link.socket, {
              type: 'input',
              id,
              data: data.toString('base64'),
            }),
        );
        return;
      }
      const next = new WebSocket(
        dest.peer.replace(/^https:/, 'wss:') + '/terminal',
        {
          ...clientTls,
          origin: site,
          handshakeTimeout: 4000,
          maxPayload: MAX_BUFFER,
          perMessageDeflate: false,
          followRedirects: false,
        },
      );
      disconnect = () => next.terminate();
      next.on('error', () => end(client, 1011));
      next.on('close', (code) => end(client, closeCode(code)));
      next.on('open', () => {
        if (
          client.readyState !== WebSocket.OPEN ||
          !send(next, chunk.toString(), MAX_BUFFER)
        )
          return next.terminate();
        start((data) => send(next, data.toString(), MAX_BUFFER));
      });
      next.on('message', (output, binary) => {
        if (binary) return end(client, 1008);
        if (!send(client, output.toString(), MAX_BUFFER)) next.terminate();
      });
    }
    client.on('message', (chunk, binary) => {
      if (client.readyState !== WebSocket.OPEN) return;
      if (binary || !chunk.length) return end(client, 1008);
      if (first) {
        first = false;
        void attach(chunk).catch(() => end(client, 1011));
      } else if (transmit) {
        if (!transmit(chunk)) client.terminate();
      } else if ((buffered += chunk.length) <= MAX_FRAME && queue.length < 64)
        queue.push(chunk);
      else end(client, 1008);
    });
  }

  const pending = { public: 0, peer: 0, agent: 0 };
  const connected = { public: new Set(), peer: new Set() };
  let reading = 0;
  async function files(req, res, internal) {
    const fail = (status) => {
      if (!res.destroyed && !res.headersSent) {
        if (!req.complete) res.setHeader('Connection', 'close');
        res.writeHead(status).end();
      }
    };
    if (!internal && req.url === '/health' && req.method === 'GET') {
      return fail(ready() && !draining ? 200 : 503);
    }
    if (req.url !== '/files') return fail(404);
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail(405);
    }
    if (!ready() || (!internal && draining) || reading >= MAX_PENDING)
      return fail(503);
    if (
      req.headers.origin !== site ||
      !req.headers.authorization?.startsWith('Bearer ')
    )
      return fail(403);
    if (req.headers['content-type'] !== 'application/json') return fail(415);
    if (Number(req.headers['content-length']) > FILE_LIMIT) return fail(413);
    const ticket = req.headers.authorization.slice(7);
    const abort = new AbortController();
    res.once('close', () => abort.abort());
    reading++;
    try {
      let body;
      try {
        body = await readBody(req);
      } catch (error) {
        return fail(error instanceof BodyTooLarge ? 413 : 400);
      }
      let owner;
      try {
        owner = readOwner(directory, ticket, 'files', body);
      } catch {
        return fail(403);
      }
      const dest = await locate(owner, internal);
      if (!dest) return fail(503);
      if (res.destroyed) return;
      const route = dest.link ? 'local' : 'peer';
      let result;
      try {
        result = await (dest.link
          ? localFiles(dest.link, ticket, body)
          : postFiles({
              peer: dest.peer,
              tls: clientTls,
              site,
              ticket,
              body,
              signal: AbortSignal.any([abort.signal, outbound.signal]),
            }));
      } catch (error) {
        return fail(error?.code === 'ABORT_ERR' ? 504 : 502);
      }
      const status = [200, 400, 403, 409, 413, 502, 503, 504].includes(
        result.status,
      )
        ? result.status
        : 502;
      log('response', 'files', route, status);
      if (status !== 200) return fail(status);
      if (!res.destroyed)
        res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(result.body);
    } finally {
      // Keep counting responses until the last buffered bytes are flushed.
      if (!res.headersSent || res.writableFinished || res.destroyed) reading--;
      else
        res.once('close', () => {
          reading--;
        });
    }
  }

  function trusted(req, internal) {
    if (!internal) return true;
    if (!req.socket.authorized) return false;
    const cert = req.socket.getPeerCertificate();
    if (dynamic) return validNodeCertificate(cert, peerSuffix, node);
    return Object.values(peers).some((origin) => {
      const host = URL.parse(origin)?.hostname;
      return host && !checkServerIdentity(host.replace(/^\[|\]$/g, ''), cert);
    });
  }

  function upgrade(server, agent, internal = false) {
    const pool = agent ? connectors : browsers;
    const kind = agent ? 'agent' : internal ? 'peer' : 'public';
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => socket.destroy());
      function reject(status) {
        socket.end(
          'HTTP/1.1 ' +
            status +
            '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
        );
      }
      if (!ready() || (!internal && draining))
        return reject('503 Service Unavailable');
      if (
        !trusted(req, internal) ||
        req.url !== (agent ? '/agent' : '/terminal') ||
        (agent
          ? req.headers.origin !== undefined
          : req.headers.origin !== site) ||
        req.headers['sec-websocket-protocol'] !== undefined
      )
        return reject('403 Forbidden');
      if (
        pool.clients.size >= (agent ? 256 : 512) ||
        pending[kind] >= MAX_PENDING
      )
        return reject('429 Too Many Requests');
      pool.handleUpgrade(req, socket, head, (client) => {
        pending[kind]++;
        let waiting = true;
        function admitted() {
          if (!waiting) return;
          waiting = false;
          pending[kind]--;
        }
        client.once('close', admitted);
        if (agent) {
          acceptAgent(client, {
            directory,
            node,
            registry,
            agents,
            claims,
            track,
            ready,
            admitted,
            accepting: () => ready() && !draining,
          });
        } else {
          client.once('close', () => connected[kind].delete(client));
          terminal(client, internal, () => {
            admitted();
            connected[kind].add(client);
          });
        }
      });
    });
  }

  function frontend(tls, internal) {
    const server = createServer(
      {
        ...tls,
        handshakeTimeout: HANDSHAKE_MS,
        connectionsCheckingInterval: 1000,
      },
      (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        if (!trusted(req, internal)) return res.writeHead(403).end();
        void files(req, res, internal).catch(() => {
          if (!res.headersSent && !res.destroyed) res.writeHead(503).end();
        });
      },
    );
    upgrade(server, false, internal);
    return server;
  }
  const publicServer = frontend(publicTls, false);
  const peerServer = frontend(
    { ...peerTls, requestCert: true, rejectUnauthorized: true },
    true,
  );
  const agentServer = createServer(
    {
      ...agentTls,
      handshakeTimeout: HANDSHAKE_MS,
      connectionsCheckingInterval: 1000,
    },
    (_, res) => res.writeHead(404).end(),
  );
  upgrade(agentServer, true);
  const servers = [publicServer, peerServer, agentServer];
  let listeners = 0;
  for (const server of servers) {
    server.requestTimeout = 10000;
    server.headersTimeout = HANDSHAKE_MS;
    server.maxConnections = 1024;
    server.setTimeout(15000);
    server.once('listening', () => {
      if (++listeners === servers.length) log('started');
    });
    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
    });
  }
  function stats() {
    return {
      browsers: connected.public.size,
      agents: agents.size,
      peers: connected.peer.size,
    };
  }
  function drain() {
    if (!draining) log('draining');
    draining = true;
  }
  async function shutdown() {
    closing = true;
    outbound.abort();
    const closed = [];
    for (const pool of [browsers, connectors]) {
      for (const socket of pool.clients) {
        closed.push(new Promise((resolve) => socket.once('close', resolve)));
        socket.terminate();
      }
    }
    for (const server of servers) {
      closed.push(new Promise((resolve) => server.close(resolve)));
      server.closeAllConnections();
    }
    for (const socket of sockets) socket.destroy();
    await Promise.all(closed);
    // Redis must remain usable until these compare-and-delete releases finish.
    await bounded(Promise.allSettled(tasks), HANDSHAKE_MS).catch(() =>
      log('release_timeout'),
    );
    log('stopped');
  }
  let shuttingDown;
  function close() {
    shuttingDown ??= shutdown();
    return shuttingDown;
  }
  return { publicServer, peerServer, agentServer, close, drain, stats };
}
