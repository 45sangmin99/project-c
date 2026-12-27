import { lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { isAbsolute } from 'node:path';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  hasFields,
  isEvent,
  MAX_BUFFER,
  MAX_FRAME,
  SOCKET,
  WORKSPACE,
} from './protocol.mjs';
import { createVerifier } from './ticket.mjs';

const TIMEOUTS = {
  auth: 5000,
  lease: 55_000,
  idle: 15 * 60_000,
  total: 2 * 60 * 60_000,
};

export function openRunner(path = SOCKET) {
  return new WebSocket(`ws+unix://${path}:/`, {
    handshakeTimeout: 5000,
    maxPayload: MAX_BUFFER,
    perMessageDeflate: false,
  });
}

export function createGateway({
  owner,
  key,
  site,
  providers,
  workspace = WORKSPACE,
  files,
  connectRunner = openRunner,
  timeouts: overrides,
}) {
  const timeouts = { ...TIMEOUTS, ...overrides };
  const authorize = createVerifier({ owner, key, site, workspace, providers });
  const server = createServer(async (req, res) => {
    if (req.url === '/files' && active) {
      res.writeHead(409, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    if (req.url === '/terminal' || !files) {
      res.writeHead(404).end();
      return;
    }
    try {
      await files(req, res);
    } catch {
      if (!res.headersSent) {
        res.writeHead(500);
      }
      res.end();
    }
  });
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_FRAME,
    perMessageDeflate: false,
  });
  let active;

  server.on('upgrade', (req, socket, head) => {
    if (
      req.url !== '/terminal' ||
      req.headers.origin !== site ||
      req.headers['sec-websocket-protocol'] ||
      sockets.clients.size >= 8
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(req, socket, head, attach);
  });

  function attach(browser) {
    let runner;
    let stopped = false;
    let session;
    let lease;
    let deadline;
    let heartbeat;
    let idle = setTimeout(() => stop(1008), timeouts.auth);
    const pending = [];
    let pendingBytes = 0;

    function stop(code) {
      if (stopped) {
        return;
      }
      stopped = true;
      clearTimeout(lease);
      clearTimeout(deadline);
      clearInterval(heartbeat);
      clearTimeout(idle);
      if (active === browser) {
        active = undefined;
      }
      runner?.terminate();
      browser.close(code);
    }

    function open(initial) {
      if (active) {
        stop(1013);
        return;
      }
      active = browser;
      session = initial;
      lease = setTimeout(() => stop(1008), timeouts.lease);
      clearTimeout(idle);
      idle = setTimeout(() => stop(1008), timeouts.idle);
      deadline = setTimeout(() => stop(1008), timeouts.total);
      let alive = true;
      browser.on('pong', () => {
        alive = true;
      });
      heartbeat = setInterval(() => {
        if (!alive || browser.readyState !== WebSocket.OPEN) {
          stop(1008);
          return;
        }
        alive = false;
        browser.ping();
      }, 25_000);
      runner = connectRunner();
      runner.on('error', () => stop(1011));
      runner.on('close', (code) => stop(code === 1000 ? 1000 : 1011));
      runner.on('open', () => {
        // Never forward the browser ticket, headers, owner or signing key.
        runner.send(JSON.stringify(session));
        for (const text of pending) {
          runner.send(text);
        }
        pending.length = 0;
      });
      runner.on('message', (chunk, binary) => {
        if (binary || browser.bufferedAmount + chunk.length > MAX_BUFFER) {
          stop(1011);
        } else if (browser.readyState === WebSocket.OPEN) {
          browser.send(chunk, { binary: false });
        }
      });
    }

    browser.on('error', () => stop(1008));
    browser.on('close', () => stop(1000));
    browser.on('message', (chunk, binary) => {
      if (stopped || binary) {
        stop(1008);
        return;
      }
      try {
        const frame = JSON.parse(chunk.toString());
        if (!runner) {
          open(authorize(frame));
          return;
        }
        if (hasFields(frame, ['type', 'ticket']) && frame.type === 'renew') {
          const next = authorize({ ticket: frame.ticket, cols: 80, rows: 24 });
          if (
            next.provider !== session.provider ||
            next.mode !== session.mode ||
            next.problem !== session.problem
          ) {
            stop(1008);
            return;
          }
          lease.refresh();
          return;
        }
        if (!isEvent(frame)) {
          stop(1008);
          return;
        }
        if (frame.type === 'input') {
          idle.refresh();
        }
        const text = JSON.stringify(frame);
        if (runner.readyState === WebSocket.CONNECTING) {
          pendingBytes += Buffer.byteLength(text);
          if (pendingBytes <= MAX_FRAME) {
            pending.push(text);
            return;
          }
        } else if (
          runner.readyState === WebSocket.OPEN &&
          runner.bufferedAmount + chunk.length <= MAX_BUFFER
        ) {
          runner.send(text);
          return;
        }
        stop(1008);
      } catch {
        stop(1008);
      }
    });
  }

  return server;
}

if (import.meta.main) {
  const root = lstatSync(WORKSPACE);
  if (
    process.platform !== 'linux' ||
    process.getuid() !== 10001 ||
    process.getgid() !== 10000 ||
    !root.isDirectory() ||
    root.uid !== 10001 ||
    root.gid !== 10000 ||
    (root.mode & 0o777) !== 0o750
  ) {
    throw new Error('Invalid gateway isolation');
  }
  const config = {
    owner: process.env.SPHINX_OWNER,
    key: process.env.SPHINX_DESKTOP_KEY,
    site: process.env.SPHINX_SITE,
    workspace: WORKSPACE,
  };
  delete process.env.SPHINX_DESKTOP_KEY;
  const { createFilesHandler } = await import('./files.mjs');
  const providers = process.env.SPHINX_PROVIDERS?.split(',');
  const server = createGateway({
    ...config,
    providers,
    files: createFilesHandler(config),
  });
  const origin = process.env.SPHINX_RELAY_AGENT_ORIGIN;
  const caFile = process.env.SPHINX_RELAY_AGENT_CA_FILE;
  if (origin === undefined && caFile === undefined) {
    server.listen(8787, '0.0.0.0');
  } else {
    // Never fall back to a TCP listener when reverse mode is misconfigured.
    const { keepConnected } = await import('./reverse-agent.mjs');
    const dir = mkdtempSync('/tmp/sphinx-gateway-');
    const socketPath = dir + '/gateway.sock';
    process.on('exit', () => rmSync(dir, { force: true, recursive: true }));
    let stop;
    let closing = false;
    function shutdown() {
      if (closing) return;
      closing = true;
      stop?.();
      server.close();
      server.closeAllConnections();
    }
    try {
      if (!origin || (caFile !== undefined && !isAbsolute(caFile))) {
        throw new Error('Invalid relay configuration');
      }
      const ca = caFile === undefined ? undefined : readFileSync(caFile);
      server.listen(socketPath);
      await once(server, 'listening');
      stop = keepConnected({ ...config, socketPath, origin, ca });
      process.once('SIGTERM', shutdown);
      process.once('SIGINT', shutdown);
    } catch {
      shutdown();
      console.error('Reverse gateway startup failed');
      process.exitCode = 1;
    }
  }
}
