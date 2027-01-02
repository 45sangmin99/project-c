import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Injectable,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import {
  workspaceAuth,
  workspaceInput,
  type WorkspaceInput,
} from '@project-c/contracts';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import { AccessTokenVerifier } from '../identity/access-token.js';
import { staffReply } from '../catalog/attempt-version.js';
import { GatewayLink } from './gateway-link.js';
import { PreviewProxy } from './preview-proxy.js';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceEvents } from './workspace-events.js';
import {
  type Attempt,
  canConnect,
  isWorking,
  loginExpired,
} from './workspace-policy.js';
import { WorkspaceStore } from './workspace-store.js';
import { browserHash, guestOwner } from './guest-access.js';

function humanActivity(msg: WorkspaceInput): boolean {
  switch (msg.type) {
    case 'file.write':
    case 'file.delete':
    case 'notes.save':
    case 'staff.send':
    case 'tool.decision':
    case 'chat.send':
    case 'chat.queue':
    case 'chat.cancel':
    case 'session.create':
    case 'session.update':
    case 'session.remove':
    case 'session.undo':
    case 'git.commit':
    case 'git.tree':
    case 'git.branch':
    case 'git.switch':
    case 'git.merge':
      return true;
    case 'terminal.input':
    case 'shell.input':
      return !!msg.data.text;
    case 'web.action':
      return msg.data.action.startsWith('edit.') || msg.data.action === 'paste';
    default:
      return false;
  }
}

function allowed(a: Attempt, msg: WorkspaceInput): boolean {
  if (!canConnect(a)) return false;
  if (
    a.guestId &&
    msg.type === 'session.update' &&
    msg.data.approval === 'auto'
  )
    return false;
  if (a.state === 'READY' && loginExpired(a)) return false;
  if (
    msg.type.startsWith('login.') ||
    ((msg.type === 'terminal.input' || msg.type === 'terminal.resize') &&
      msg.data.terminal === 'login')
  ) {
    return !a.guestId && (a.state === 'READY' || isWorking(a));
  }
  return isWorking(a);
}
function deny(socket: WebSocket, code: string, retryable: boolean): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type: 'error', code, retryable }));
  socket.close(retryable ? 1013 : 4403, code);
}

@Injectable()
export class WorkspaceRelay
  implements
    OnApplicationBootstrap,
    BeforeApplicationShutdown,
    OnApplicationShutdown
{
  private readonly sockets = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 12 * 1024 * 1024,
  });
  private server?: Server;
  constructor(
    private readonly adapter: HttpAdapterHost,
    private readonly verifier: AccessTokenVerifier,
    private readonly store: WorkspaceStore,
    private readonly config: WorkspaceConfig,
    private readonly gateway: GatewayLink,
    private readonly events: WorkspaceEvents,
    private readonly preview: PreviewProxy,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.enabled) return;
    this.server = this.adapter.httpAdapter.getHttpServer();
    this.server?.on('upgrade', this.handle);
  }
  async beforeApplicationShutdown(): Promise<void> {
    this.server?.off('upgrade', this.handle);
    if (this.config.role !== 'relay') return;
    const until = Date.now() + 20000;
    while (this.sockets.clients.size && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    for (const socket of this.sockets.clients) socket.close(1012, 'RECONNECT');
  }
  onApplicationShutdown(): void {
    this.server?.off('upgrade', this.handle);
    for (const socket of this.sockets.clients) socket.terminate();
    this.sockets.close();
  }
  private readonly handle = (
    request: IncomingMessage,
    stream: Duplex,
    head: Buffer,
  ): void => {
    if (this.preview.matches(request)) {
      this.preview.upgrade(request, stream, head);
      return;
    }
    const match = request.url?.match(/^\/ws\/v1\/attempts\/([a-f0-9-]+)$/i);
    if (
      !match ||
      !z.uuid().safeParse(match[1]).success ||
      request.headers.origin !== this.config.origin
    ) {
      stream.destroy();
      return;
    }
    this.sockets.handleUpgrade(request, stream, head, (browser) => {
      browser.on('error', () => browser.terminate());
      const timer = setTimeout(() => browser.terminate(), 5000);
      browser.once('message', (raw, binary) => {
        clearTimeout(timer);
        if (binary) {
          deny(browser, 'AUTH', false);
          return;
        }
        void this.authenticate(
          browser,
          request,
          match[1],
          raw.toString(),
        ).catch(() => deny(browser, 'RECONNECT', true));
      });
    });
  };

  private async authenticate(
    browser: WebSocket,
    request: IncomingMessage,
    id: string,
    raw: string,
  ): Promise<void> {
    const auth = workspaceAuth.safeParse(JSON.parse(raw));
    if (!auth.success) {
      deny(browser, 'AUTH', false);
      return;
    }
    const user = await this.verifier.findSession(request);
    const owner =
      user?.id ??
      (await guestOwner(
        this.store,
        browserHash(request, this.config),
        id,
      ).catch(() => null));
    if (!owner) {
      deny(browser, 'AUTH', false);
      return;
    }
    const expiresAt = user?.expiresAt ?? Date.now() + 5 * 60_000;
    const a = await this.store
      .consume(owner, id, auth.data.ticket)
      .catch(() => null);
    if (!a) {
      deny(browser, 'TICKET', false);
      return;
    }
    const gateway = await this.gateway.connect(a, 'browser');
    if (browser.readyState !== WebSocket.OPEN) {
      gateway.close();
      return;
    }
    let connected = false;
    let lastAlive = Date.now();
    // 재접속은 웹의 쿠키 갱신과 새 일회용 접속권 발급을 거친다.
    const renew = setTimeout(
      () => browser.close(1012, 'REAUTHENTICATE'),
      Math.max(0, expiresAt - Date.now()),
    );
    const heartbeat = setInterval(() => {
      if (Date.now() - lastAlive > 45000) {
        browser.terminate();
        return;
      }
      if (browser.readyState === WebSocket.OPEN) browser.ping();
    }, 15000);
    browser.on('pong', () => {
      lastAlive = Date.now();
    });
    browser.once('close', () => {
      clearTimeout(renew);
      clearInterval(heartbeat);
      gateway.close();
      if (connected) void this.store.presence(a, false).catch(() => undefined);
    });
    gateway.on('error', () => deny(browser, 'RECONNECT', true));
    gateway.on('close', (code) => {
      if (code === 4409 && browser.readyState === WebSocket.OPEN) {
        browser.send(
          JSON.stringify({
            type: 'error',
            code: 'DUPLICATE',
            retryable: false,
          }),
        );
        browser.close(4409, 'DUPLICATE');
      } else if (browser.readyState === WebSocket.OPEN)
        browser.close(1012, 'RECONNECT');
    });
    gateway.on('message', (data, binary) => {
      if (binary || browser.readyState !== WebSocket.OPEN) return;
      if (!connected) {
        let hello: unknown;
        try {
          hello = JSON.parse(data.toString());
        } catch {
          deny(browser, 'RECONNECT', true);
          return;
        }
        if (
          !z.object({ type: z.literal('auth.ok') }).safeParse(hello).success
        ) {
          deny(browser, 'RECONNECT', true);
          return;
        }
        connected = true;
        void this.store.presence(a, true).catch(() => undefined);
      }
      if (browser.bufferedAmount > 16 * 1024 * 1024) {
        deny(browser, 'SLOW', true);
        return;
      }
      browser.send(data.toString());
    });
    let queue = Promise.resolve();
    let staffQueue = Promise.resolve();
    let lastActivity = 0;
    browser.on('message', (data, binary) => {
      if (binary || !connected) {
        deny(browser, 'INPUT', false);
        return;
      }
      let payload: unknown;
      try {
        payload = JSON.parse(data.toString());
      } catch {
        deny(browser, 'INPUT', true);
        return;
      }
      const msg = workspaceInput.safeParse(payload);
      if (!msg.success) return;
      // 의미 분류를 기다리는 동안 코드 편집이나 터미널 입력을 막지 않는다.
      const staff = msg.data.type === 'staff.send';
      const job = (staff ? staffQueue : queue)
        .then(async () => {
          if (
            gateway.readyState !== WebSocket.OPEN ||
            browser.readyState !== WebSocket.OPEN ||
            expiresAt <= Date.now()
          )
            return;
          const latest = await this.store.owned(owner, id);
          if (latest.taskId !== a.taskId || !allowed(latest, msg.data)) {
            if (browser.readyState === WebSocket.OPEN)
              browser.send(
                JSON.stringify({
                  type: 'error',
                  code: 'STATE',
                  retryable: true,
                }),
              );
            return;
          }
          if (gateway.bufferedAmount > 16 * 1024 * 1024) {
            deny(browser, 'SLOW', true);
            return;
          }
          if (
            latest.guestId &&
            humanActivity(msg.data) &&
            Date.now() - lastActivity >= 1000
          ) {
            await this.store.activity(latest);
            lastActivity = Date.now();
          }
          if (msg.data.type === 'staff.send') {
            const { text, person, quote } = msg.data.data;
            const reply = await staffReply(this.store.db, latest, text, person);
            const now = await this.store.owned(owner, id);
            if (
              now.taskId !== a.taskId ||
              !allowed(now, msg.data) ||
              gateway.readyState !== WebSocket.OPEN ||
              browser.readyState !== WebSocket.OPEN ||
              expiresAt <= Date.now()
            )
              return;
            gateway.send(
              JSON.stringify({
                type: 'staff.send',
                data: { text, reply, person, quote },
              }),
            );
          } else if (msg.data.type === 'preview.open') {
            const { requestId, data } = msg.data;
            browser.send(
              JSON.stringify({
                type: 'preview.result',
                requestId,
                ok: true,
                data: {
                  url: latest.guestId
                    ? null
                    : this.preview.urlFor(latest, data.port),
                },
              }),
            );
          } else gateway.send(JSON.stringify(msg.data));
        })
        .catch(() => deny(browser, 'INPUT', true));
      if (staff) staffQueue = job;
      else queue = job;
    });
    const history =
      !a.guestId && a.generation > 1 && a.startedAt
        ? await this.events
            .resumable(a)
            .catch(() => ({ lines: [], sessions: [] }))
        : { lines: [], sessions: [] };
    if (gateway.readyState === WebSocket.OPEN)
      gateway.send(
        JSON.stringify({
          type: 'attach',
          history: history.lines,
          sessions: history.sessions,
          model: a.model,
        }),
      );
  }
}
