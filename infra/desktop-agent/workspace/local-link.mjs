import { randomUUID } from 'node:crypto';
import { chmod, chown, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';

export const runnerSocket = '/run/sphinx/pty.sock';
export const collectorSocket = '/run/collector/events.sock';
const options = { perMessageDeflate: false, maxPayload: 16 * 1024 * 1024 };

export function send(socket, value) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value));
}
export function failure(code) {
  return Object.assign(new Error('Workspace operation failed'), { code });
}
export function reason(error) {
  return typeof error?.code === 'string' && /^[A-Z_]{2,40}$/.test(error.code)
    ? error.code
    : 'UNAVAILABLE';
}
export async function listen(path, handle) {
  await mkdir(dirname(path), { recursive: true });
  await chown(dirname(path), 0, 10000);
  await chmod(dirname(path), 0o750);
  await rm(path, { force: true });
  const server = createServer();
  const sockets = new WebSocketServer({ server, ...options });
  sockets.on('connection', (socket) => {
    socket.on('error', () => socket.terminate());
    socket.on('message', (raw) => {
      let frame;
      try {
        frame = JSON.parse(raw.toString());
      } catch {
        socket.terminate();
        return;
      }
      Promise.resolve()
        .then(() => handle(frame, (packet) => send(socket, packet)))
        .then((data) => {
          if (frame.rpc) send(socket, { reply: frame.rpc, data: data ?? {} });
        })
        .catch((error) => {
          if (frame.rpc)
            send(socket, { reply: frame.rpc, error: reason(error) });
        });
    });
  });
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(path, resolve),
  );
  await chown(path, 0, 10000);
  await chmod(path, 0o660);
  return (value) => {
    for (const socket of sockets.clients) send(socket, value);
  };
}

export class LocalLink {
  constructor(path, notify) {
    this.path = path;
    this.notify = notify;
    this.pending = new Map();
  }
  async open() {
    if (this.socket?.readyState === WebSocket.OPEN) return this.socket;
    if (this.connecting) return this.connecting;
    this.connecting = new Promise((resolve, reject) => {
      const socket = new WebSocket('ws+unix://' + this.path + ':/', options);
      socket.on('error', () => reject(failure('DISCONNECTED')));
      socket.once('open', () => {
        this.socket = socket;
        resolve(socket);
      });
      socket.on('close', () => {
        if (this.socket !== socket) return;
        this.socket = null;
        for (const complete of this.pending.values())
          complete({ error: 'DISCONNECTED' });
      });
      socket.on('message', (data) => {
        try {
          const frame = JSON.parse(data.toString());
          if (frame.reply) this.pending.get(frame.reply)?.(frame);
          else this.notify(frame);
        } catch {
          socket.terminate();
        }
      });
    }).finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }
  async call(method, data = {}, timeout = 12000) {
    const socket = await this.open();
    const rpc = randomUUID();
    return new Promise((resolve, reject) => {
      const finish = (frame) => {
        clearTimeout(timer);
        this.pending.delete(rpc);
        if (frame.error) reject(failure(frame.error));
        else resolve(frame.data);
      };
      const timer = setTimeout(() => finish({ error: 'TIMEOUT' }), timeout);
      this.pending.set(rpc, finish);
      send(socket, { rpc, method, data });
    });
  }
}
