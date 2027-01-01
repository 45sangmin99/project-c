import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import WebSocket, { WebSocketServer } from 'ws';
import { listPorts, readPage, startCommand } from './workspace/preview.mjs';
import { proxyRequest, proxyUpgrade, requestHeaders, responseHeaders } from './workspace/preview-proxy.mjs';

const origin = 'https://abc.preview.test';
const frame = 'https://sphinx.test';
async function listen(t, handler) {
  const server = createServer(handler).listen(0, 'localhost');
  await once(server, 'listening');
  t.after(() => server.close());
  return { server, port: server.address().port };
}

test('응시자와 AI의 계정이 연 포트만 찾는다', async () => {
  const table = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:1435 00000000:0000 0A 00000000:00000000 00:00000000 00000000 11001        0 1 1
   1: 00000000:2253 00000000:0000 0A 00000000:00000000 00:00000000 00000000 10001        0 2 1
   2: 0100007F:0BB8 0100007F:9C40 01 00000000:00000000 00:00000000 00000000 11001        0 3 1
   3: 0100007F:0050 00000000:0000 0A 00000000:00000000 00:00000000 00000000 11001        0 4 1`;
  const table6 = `  sl  local_address remote_address st
   0: 00000000000000000000000001000000:0BB9 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000 11000        0 5 1`;
  const read = async (path) => (path.endsWith('6') ? table6 : table);
  assert.deepEqual(await listPorts([11000, 11001], read), [3001, 5173]);
  assert.deepEqual(await listPorts([11000], async () => { throw new Error('없음'); }), []);
});

test('중계에 쓴 접속권은 넘기지 않고 응시자의 앱이 보낸 것만 넘긴다', () => {
  const headers = requestHeaders({
    host: 'abc.preview.test', authorization: 'Bearer relay', 'x-sphinx-preview': '5173', 'x-sphinx-authorization': 'Bearer app',
    'x-forwarded-for': '10.0.0.1', connection: 'keep-alive', origin, referer: origin + '/a', cookie: 'a=1',
  }, { port: 5173, origin });
  assert.deepEqual(headers, {
    host: 'localhost:5173', authorization: 'Bearer app', origin: 'http://localhost:5173', referer: 'http://localhost:5173/a', cookie: 'a=1',
  });
  assert.equal(requestHeaders({ authorization: 'Bearer relay' }, { port: 1, origin }).authorization, undefined);
});

test('풀이 화면 안에서만 열리게 하고 다른 주소에 닿는 쿠키와 설정을 뺀다', () => {
  const headers = responseHeaders({
    'content-type': 'text/html', 'x-frame-options': 'DENY', 'strict-transport-security': 'max-age=1; includeSubDomains',
    'content-security-policy': "default-src 'self'; frame-ancestors 'self'", location: 'http://localhost:5173/login?a=1',
    'set-cookie': ['sid=1; Domain=.preview.test; Path=/; HttpOnly; SameSite=Lax'],
  }, { port: 5173, origin, frame });
  assert.deepEqual(headers, {
    'content-type': 'text/html', 'content-security-policy': ["default-src 'self'", 'frame-ancestors ' + frame],
    'referrer-policy': 'same-origin', 'x-robots-tag': 'noindex', location: '/login?a=1',
    'set-cookie': ['sid=1; Path=/; HttpOnly; Secure; SameSite=None; Partitioned'],
  });
  // 다른 곳으로 보내는 답은 바꾸지 않는다.
  assert.equal(responseHeaders({ location: 'http://localhost:51730/' }, { port: 5173, origin, frame }).location, 'http://localhost:51730/');
});

test('본문이 있는 요청과 WebSocket을 응시자의 서버로 잇는다', async (t) => {
  const app = await listen(t, async (incoming, response) => {
    let body = '';
    for await (const chunk of incoming) body += chunk;
    response.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ path: incoming.url, host: incoming.headers.host, body }));
  });
  const echo = new WebSocketServer({ server: app.server });
  echo.on('connection', (socket) => socket.on('message', (data) => socket.send('답 ' + data)));
  const target = { port: app.port, origin, frame };
  const proxy = await listen(t, (incoming, response) => proxyRequest(incoming, response, target));
  proxy.server.on('upgrade', (incoming, socket, head) => proxyUpgrade(incoming, socket, head, target));
  const answer = await fetch(`http://localhost:${proxy.port}/api/%EC%B1%85?a=1`, { method: 'POST', body: '내용' });
  assert.equal(answer.status, 201);
  assert.deepEqual(await answer.json(), { path: '/api/%EC%B1%85?a=1', host: 'localhost:' + app.port, body: '내용' });
  const socket = new WebSocket(`ws://localhost:${proxy.port}/hmr`);
  await once(socket, 'open');
  socket.send('안녕');
  assert.equal(String((await once(socket, 'message'))[0]), '답 안녕');
  socket.close();
  await once(socket, 'close');
  for (const client of echo.clients) client.terminate();
});

test('서버가 꺼졌으면 안내를 보인다', async (t) => {
  const gone = createServer().listen(0, 'localhost');
  await once(gone, 'listening');
  const { port } = gone.address();
  gone.close();
  const proxy = await listen(t, (incoming, response) => proxyRequest(incoming, response, { port, origin, frame }));
  const outgoing = request({ port: proxy.port, host: 'localhost' }).end();
  const [response] = await once(outgoing, 'response');
  response.resume();
  assert.equal(response.statusCode, 502);
});

test('응답의 상태와 내용을 읽고, 큰 답은 자르고, 글이 아니면 표시만 한다', async (t) => {
  const { port } = await listen(t, (incoming, response) => {
    if (incoming.url === '/big') return response.end('가'.repeat(600_000));
    if (incoming.url === '/image') return response.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from([1, 2]));
    if (incoming.url === '/move') return response.writeHead(302, { location: '/' }).end();
    response.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ url: incoming.url }));
  });
  const page = await readPage(port, '/책?q=1');
  assert.deepEqual([page.status, page.isBinary, JSON.parse(page.text).url], [404, false, '/%EC%B1%85?q=1']);
  const big = await readPage(port, '/big');
  assert.deepEqual([big.isCut, big.text.length < 600_000], [true, true]);
  assert.deepEqual([(await readPage(port, '/image')).isBinary, (await readPage(port, '/move')).location], [true, '/']);
  // 경로로 다른 서버를 가리킬 수 없다.
  assert.equal(JSON.parse((await readPage(port, '//example.com/a')).text).url, '/a');
});

// 작업 폴더의 파일은 Linux의 /proc을 거쳐 읽는다.
const linux = { skip: process.platform === 'linux' ? false : 'Linux에서만 읽을 수 있다' };
test('받은 파일을 보고 서버를 켜는 명령을 권한다', linux, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'sphinx-preview-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  assert.equal(await startCommand(directory), null);
  await writeFile(join(directory, 'index.html'), '<p>');
  assert.equal(await startCommand(directory), 'python3 -m http.server 8000');
  await writeFile(join(directory, 'package.json'), '{"scripts":{"start":"node a.js"}}');
  assert.equal(await startCommand(directory), 'npm start');
  await writeFile(join(directory, 'package.json'), '{"scripts":{"start":"node a.js","dev":"vite"}}');
  assert.equal(await startCommand(directory), 'npm run dev');
});
