import { isAbsolute, normalize } from 'node:path';
import { WebSocket } from 'ws';
import {
  check,
  closeCode,
  FILE_LIMIT,
  postFiles,
  send,
  signAgent,
  WIRE_LIMIT,
} from './relay-wire.mjs';
import { hasFields, MAX_BUFFER, MAX_FRAME } from './protocol.mjs';

const REQUEST_ID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const RETRY_MIN = 500;
const RETRY_MAX = 15_000;

function checkOrigin(origin, protocol) {
  const url = typeof origin === 'string' && URL.parse(origin);
  check(
    url?.protocol === protocol && url.origin === origin && url.port !== '0',
  );
}

function decodeFrame(data, limit) {
  check(
    typeof data === 'string' &&
      data.length > 0 &&
      data.length <= Math.ceil(limit / 3) * 4,
  );
  const bytes = Buffer.from(data, 'base64');
  check(bytes.length <= limit && bytes.toString('base64') === data);
  return bytes;
}

// The Unix gateway is the final authority for all user tickets and files.
export function connectAgent({
  origin,
  owner,
  key,
  site,
  socketPath,
  ca,
  onReady,
}) {
  checkOrigin(origin, 'wss:');
  checkOrigin(site, 'https:');
  check(typeof owner === 'string' && /^[a-f0-9]{64}$/.test(owner));
  check(typeof key === 'string' && key.length >= 32 && key.trim() === key);
  check(
    typeof socketPath === 'string' &&
      isAbsolute(socketPath) &&
      normalize(socketPath) === socketPath &&
      /^[a-zA-Z0-9_./-]+$/.test(socketPath) &&
      Buffer.byteLength(socketPath) <=
        (process.platform === 'darwin' ? 103 : 107),
  );
  check(
    ca === undefined ||
      ((Buffer.isBuffer(ca) || typeof ca === 'string') && ca.length > 0),
  );
  check(onReady === undefined || typeof onReady === 'function');

  const upstream = new WebSocket(origin + '/agent', {
    ca,
    rejectUnauthorized: true,
    perMessageDeflate: false,
    handshakeTimeout: 5000,
    maxPayload: WIRE_LIMIT,
  });
  let stage = 'challenge';
  let terminal;
  let pendingFile;
  let watchdog = setTimeout(() => upstream.terminate(), 10_000);
  upstream.on('ping', () => {
    if (stage === 'ready') watchdog.refresh();
  });
  upstream.on('error', () => upstream.terminate());
  upstream.once('close', () => {
    stage = 'closed';
    clearTimeout(watchdog);
    pendingFile?.abort();
    dropTerminal();
  });

  function dropTerminal() {
    const active = terminal;
    terminal = undefined;
    if (active) {
      active.queue.length = 0;
      active.bytes = 0;
      active.socket.terminate();
    }
  }

  async function files({ id, ticket, data }) {
    if (pendingFile || terminal) {
      send(upstream, { type: 'reply', id, status: 409, data: '' });
      return;
    }
    const controller = new AbortController();
    pendingFile = controller;
    const { signal } = controller;
    try {
      const body = decodeFrame(data, FILE_LIMIT);
      const result = await postFiles({
        socketPath,
        site,
        ticket,
        body,
        signal,
      });
      if (!signal.aborted) {
        send(upstream, {
          type: 'reply',
          id,
          status: result.status,
          data: result.body.toString('base64'),
        });
      }
    } catch {
      if (!signal.aborted) {
        send(upstream, { type: 'reply', id, status: 502, data: '' });
      }
    } finally {
      pendingFile = undefined;
    }
  }

  function open({ id, data }) {
    if (terminal || pendingFile) {
      send(upstream, { type: 'close', id, code: 1013 });
      return;
    }
    const queue = [decodeFrame(data, MAX_FRAME)];
    const socket = new WebSocket('ws+unix://' + socketPath + ':/terminal', {
      origin: site,
      handshakeTimeout: 5000,
      maxPayload: MAX_BUFFER,
      perMessageDeflate: false,
    });
    terminal = { id, socket, queue, bytes: 0 };
    socket.on('error', () => socket.terminate());
    socket.once('open', () => {
      if (
        terminal?.socket !== socket ||
        upstream.readyState !== WebSocket.OPEN
      ) {
        socket.terminate();
        return;
      }
      for (const input of queue) socket.send(input, { binary: false });
      queue.length = 0;
      terminal.bytes = 0;
    });
    socket.on('message', (chunk, binary) => {
      if (terminal?.socket !== socket) return;
      if (
        binary ||
        !send(upstream, { type: 'output', id, data: chunk.toString('base64') })
      ) {
        socket.terminate();
      }
    });
    socket.once('close', (code) => {
      queue.length = 0;
      if (terminal?.socket !== socket) return;
      terminal = undefined;
      send(upstream, { type: 'close', id, code: closeCode(code) });
    });
  }

  upstream.on('message', (chunk, binary) => {
    try {
      check(!binary && upstream.readyState === WebSocket.OPEN);
      const msg = JSON.parse(chunk.toString());
      if (stage === 'challenge') {
        check(
          hasFields(msg, ['type', 'nonce']) &&
            msg.type === 'challenge' &&
            typeof msg.nonce === 'string' &&
            /^[\w-]{43}$/.test(msg.nonce),
        );
        stage = 'register';
        send(upstream, {
          type: 'register',
          owner,
          proof: signAgent(key, owner, msg.nonce),
        });
        return;
      }
      if (stage === 'register') {
        check(hasFields(msg, ['type']) && msg.type === 'ready');
        stage = 'ready';
        clearTimeout(watchdog);
        watchdog = setTimeout(() => upstream.terminate(), 30_000);
        onReady?.();
        return;
      }
      check(
        stage === 'ready' &&
          typeof msg.id === 'string' &&
          REQUEST_ID.test(msg.id),
      );
      if (msg.type === 'files') {
        check(
          hasFields(msg, ['type', 'id', 'ticket', 'data']) &&
            typeof msg.ticket === 'string' &&
            /^[\w-]{1,2048}\.[\w-]{43}$/.test(msg.ticket),
        );
        void files(msg);
        return;
      }
      if (msg.type === 'open') {
        check(hasFields(msg, ['type', 'id', 'data']));
        open(msg);
        return;
      }
      // Ignore the final in-flight frames from a terminal that has just closed.
      if (msg.id !== terminal?.id) return;
      if (msg.type === 'close') {
        dropTerminal();
        return;
      }
      check(msg.type === 'input' && hasFields(msg, ['type', 'id', 'data']));
      const input = decodeFrame(msg.data, MAX_FRAME);
      const { socket } = terminal;
      if (socket.readyState === WebSocket.CONNECTING) {
        terminal.bytes += input.length;
        check(terminal.bytes <= MAX_FRAME && terminal.queue.length <= 64);
        terminal.queue.push(input);
      } else if (socket.readyState === WebSocket.OPEN) {
        check(socket.bufferedAmount + input.length <= MAX_BUFFER);
        socket.send(input, { binary: false });
      }
    } catch {
      upstream.terminate();
    }
  });
  return upstream;
}

export function keepConnected(options, dial = connectAgent) {
  let delay = RETRY_MIN;
  let stopped = false;
  let retry;
  let stable;
  let socket;
  function connect() {
    if (stopped) return;
    socket = dial({
      ...options,
      onReady() {
        if (stopped) return;
        // A flapping relay can acknowledge registration and immediately die.
        stable = setTimeout(() => {
          delay = RETRY_MIN;
        }, 30_000);
        options.onReady?.();
      },
    });
    socket.once('close', () => {
      clearTimeout(stable);
      if (stopped) return;
      retry = setTimeout(connect, delay + Math.random() * RETRY_MIN);
      delay = Math.min(delay * 2, RETRY_MAX);
    });
  }
  connect();
  return () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(stable);
    clearTimeout(retry);
    socket.terminate();
  };
}
