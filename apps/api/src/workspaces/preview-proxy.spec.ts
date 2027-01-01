import { once } from 'node:events';
import {
  createServer,
  type IncomingHttpHeaders,
  request,
  type Server,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import type { GatewayLink } from './gateway-link.js';
import { PreviewProxy } from './preview-proxy.js';
import type { WorkspaceConfig } from './workspace-config.js';
import type { Attempt } from './workspace-policy.js';
import type { WorkspaceStore } from './workspace-store.js';

const id = '0b0f3a52-6c1f-4d0e-9f43-0a7f7f0a1c2d';
const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});
async function listen(server: Server): Promise<number> {
  servers.push(server.listen(0, '127.0.0.1'));
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
}

/** 가짜 Gateway 앞에 미리보기 중계를 켠다. */
async function start(attempt: Partial<Attempt> = {}) {
  const seen: IncomingHttpHeaders[] = [];
  const gateway = createServer((incoming, response) => {
    seen.push(incoming.headers);
    response
      .writeHead(201, { 'set-cookie': ['a=1', 'b=2'] })
      .end(incoming.method + ' ' + incoming.url);
  });
  gateway.on('upgrade', (_incoming, stream) =>
    stream.end(
      'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n인사',
    ),
  );
  const proxy = new PreviewProxy(
    {
      enabled: true,
      previewOrigin: 'https://{id}.preview.test',
      signingKey: 'secret',
      origin: 'https://sphinx.test',
      port: await listen(gateway),
    } as WorkspaceConfig,
    {
      find: () =>
        Promise.resolve({ id, state: 'RUNNING', pausedAt: null, ...attempt }),
    } as unknown as WorkspaceStore,
    {
      access: () => Promise.resolve({ host: '127.0.0.1', token: 'pass' }),
    } as unknown as GatewayLink,
  );
  const relay = createServer((incoming, response) =>
    proxy.matches(incoming)
      ? proxy.serve(incoming, response)
      : response.end('API'),
  );
  relay.on('upgrade', (incoming, stream, head) =>
    proxy.upgrade(incoming, stream, head),
  );
  const port = await listen(relay);
  const url = proxy.urlFor({ id } as Attempt, 5173);
  const call = async (headers: IncomingHttpHeaders, method = 'GET') => {
    const outgoing = request({
      host: '127.0.0.1',
      port,
      path: '/api/v1/attempts?a=1',
      method,
      headers,
    }).end();
    const [response] = await once(outgoing, 'response');
    let text = '';
    for await (const chunk of response) {
      text += chunk;
    }
    return { status: response.statusCode, headers: response.headers, text };
  };
  return { seen, port, host: new URL(url ?? '').host, call };
}

test('접속권을 붙여 보내고, 브라우저가 넣은 내부 머리글은 버린다', async () => {
  const { seen, host, call } = await start();
  const answer = await call(
    {
      host,
      authorization: 'Bearer app',
      'x-sphinx-preview': '8787',
      'x-sphinx-frame': 'https://evil.test',
    },
    'POST',
  );
  expect(answer).toMatchObject({
    status: 201,
    text: 'POST /api/v1/attempts?a=1',
  });
  expect(answer.headers['set-cookie']).toEqual(['a=1', 'b=2']);
  expect(seen[0]).toMatchObject({
    authorization: 'Bearer pass',
    'x-sphinx-authorization': 'Bearer app',
    'x-sphinx-preview': '5173',
    'x-sphinx-origin': 'https://' + host,
    'x-sphinx-frame': 'https://sphinx.test',
  });
});

test('미리보기 도메인의 틀린 주소를 API로 넘기지 않는다', async () => {
  const { seen, call } = await start();
  expect((await call({ host: 'abc.preview.test' })).status).toBe(404);
  expect((await call({ host: 'sphinx.test' })).text).toBe('API');
  expect(seen).toHaveLength(0);
});

test.each([{ state: 'SUBMITTED' }, { pausedAt: new Date() }] as const)(
  '끝났거나 멈춘 응시의 서버는 보이지 않는다: %o',
  async (attempt) => {
    const { seen, host, call } = await start(attempt);
    expect((await call({ host })).status).toBe(404);
    expect(seen).toHaveLength(0);
  },
);

test('WebSocket을 잇는다', async () => {
  const { host, port } = await start();
  const outgoing = request({
    host: '127.0.0.1',
    port,
    path: '/hmr',
    headers: { host, connection: 'Upgrade', upgrade: 'websocket' },
  }).end();
  const [, stream, head] = await once(outgoing, 'upgrade');
  let text = head.toString();
  for await (const chunk of stream) {
    text += chunk;
  }
  expect(text).toBe('인사');
});
