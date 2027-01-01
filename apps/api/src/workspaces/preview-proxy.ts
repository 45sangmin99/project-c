import {
  type ClientRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  request as open,
  type ServerResponse,
} from 'node:http';
import type { Duplex } from 'node:stream';
import { Injectable, Logger } from '@nestjs/common';
import { GatewayLink } from './gateway-link.js';
import { PreviewAddress } from './preview-address.js';
import { WorkspaceConfig } from './workspace-config.js';
import { type Attempt, isWorking } from './workspace-policy.js';
import { WorkspaceStore } from './workspace-store.js';

/** 화면 하나가 파일을 수백 개 부를 수 있어, 응시 상태를 잠깐 기억한다. */
const KEEP_MS = 2000;

/**
 * 응시자가 켠 서버를 별도 도메인으로 보여 준다. 응시자의 코드가 우리 로그인 쿠키에 닿지 않게
 * 풀이 화면과 다른 사이트의 주소에서만 응답하고, 이 도메인으로 온 요청은 API로 넘기지 않는다.
 */
@Injectable()
export class PreviewProxy {
  private readonly logger = new Logger(PreviewProxy.name);
  private readonly address: PreviewAddress | null;
  private readonly known = new Map<
    string,
    { readonly until: number; readonly attempt: Promise<Attempt | null> }
  >();

  constructor(
    private readonly config: WorkspaceConfig,
    private readonly store: WorkspaceStore,
    private readonly gateway: GatewayLink,
  ) {
    this.address =
      config.enabled && config.previewOrigin
        ? new PreviewAddress(config.previewOrigin, config.signingKey)
        : null;
  }

  /** 미리보기 도메인을 설정하지 않았으면 null이다. 웹은 응답만 보여 준다. */
  urlFor(a: Attempt, port: number): string | null {
    return this.address?.originOf(a.id, port) ?? null;
  }

  matches(request: IncomingMessage): boolean {
    return this.address?.matches(request.headers.host) ?? false;
  }

  private find(id: string): Promise<Attempt | null> {
    const now = Date.now();
    const kept = this.known.get(id);
    if (kept && kept.until > now) {
      return kept.attempt;
    }
    for (const [key, { until }] of this.known) {
      if (until <= now) {
        this.known.delete(key);
      }
    }
    const attempt = this.store.find(id);
    this.known.set(id, { until: now + KEEP_MS, attempt });
    attempt.catch(() => this.known.delete(id));
    return attempt;
  }

  /** 작업 공간의 Gateway로 보낼 요청을 연다. 풀 수 없는 응시이거나 주소가 틀리면 null이다. */
  private async connect(
    request: IncomingMessage,
    extra: IncomingHttpHeaders = {},
  ): Promise<ClientRequest | null> {
    const target = this.address?.parse(request.headers.host);
    const a = target && (await this.find(target.attemptId));
    if (!target || !a || !isWorking(a)) {
      return null;
    }
    const { host, token } = await this.gateway.access(a, 'preview');
    const headers: IncomingHttpHeaders = {};
    for (const [name, value] of Object.entries(request.headers)) {
      if (!name.startsWith('x-sphinx-')) {
        headers[name] = value;
      }
    }
    return open({
      host,
      port: this.config.port,
      method: request.method,
      path: request.url,
      headers: {
        ...headers,
        ...extra,
        ...(headers.authorization
          ? { 'x-sphinx-authorization': headers.authorization }
          : {}),
        authorization: 'Bearer ' + token,
        'x-sphinx-preview': String(target.port),
        'x-sphinx-origin': this.address?.originOf(a.id, target.port),
        'x-sphinx-frame': this.config.origin,
      },
    });
  }

  serve(request: IncomingMessage, response: ServerResponse): void {
    this.connect(request)
      .then((upstream) => {
        if (!upstream) {
          response.writeHead(404).end();
          return;
        }
        upstream.on('response', (answer) => {
          response.writeHead(
            answer.statusCode ?? 502,
            answer.statusMessage,
            answer.headers,
          );
          answer.on('error', () => response.destroy());
          answer.pipe(response);
        });
        upstream.on('error', () => refuse(response));
        response.on('close', () => upstream.destroy());
        request.pipe(upstream);
      })
      .catch((error: unknown) => {
        this.logger.warn(`미리보기에 연결하지 못했습니다. ${error}`);
        refuse(response);
      });
  }

  upgrade(request: IncomingMessage, stream: Duplex, head: Buffer): void {
    stream.on('error', () => stream.destroy());
    this.connect(request, {
      connection: 'Upgrade',
      upgrade: request.headers.upgrade,
    })
      .then((upstream) => {
        if (!upstream) {
          stream.destroy();
          return;
        }
        upstream.on('error', () => stream.destroy());
        upstream.on('response', () => stream.destroy());
        upstream.on('upgrade', (answer, other, rest) => {
          const lines = [`HTTP/1.1 101 ${answer.statusMessage}`];
          for (let i = 0; i < answer.rawHeaders.length; i += 2) {
            lines.push(`${answer.rawHeaders[i]}: ${answer.rawHeaders[i + 1]}`);
          }
          stream.write(lines.join('\r\n') + '\r\n\r\n');
          stream.write(rest);
          other.write(head);
          other.on('error', () => stream.destroy());
          other.on('close', () => stream.destroy());
          stream.on('close', () => other.destroy());
          other.pipe(stream).pipe(other);
        });
        stream.on('close', () => upstream.destroy());
        upstream.end();
      })
      .catch(() => stream.destroy());
  }
}

function refuse(response: ServerResponse): void {
  if (response.headersSent) {
    response.destroy();
  } else {
    response.writeHead(502).end();
  }
}
