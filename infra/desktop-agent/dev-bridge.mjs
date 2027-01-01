// dev의 사설 네트워크에서만 바인딩한다. 로그인이나 세션 내용을 보관하지 않는다.
import { lookup } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as createTLS } from 'node:https';
import { connect } from 'node:net';
import { pathToFileURL } from 'node:url';

const destinations = new Set([
  'accounts.google.com', 'oauth2.googleapis.com', 'www.googleapis.com',
  'openidconnect.googleapis.com', 'antigravity.google', 'antigravity.googleapis.com',
  'cloudcode-pa.googleapis.com', 'daily-cloudcode-pa.googleapis.com',
  'generativelanguage.googleapis.com', 'aida.googleapis.com',
  'serviceusage.googleapis.com', 'play.googleapis.com', 'www.gstatic.com',
  'registry.npmjs.org', 'pypi.org', 'files.pythonhosted.org',
]);
const nonPublic = /^(?:0\.|10\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.(?:0|168)\.|198\.(?:18|19)\.|(?:22[4-9]|23\d|24\d|25[0-5])\.)/;
export function destination(authority) {
  if (typeof authority !== 'string' || !authority.endsWith(':443')) return null;
  const host = authority.slice(0, -4).toLowerCase();
  return destinations.has(host) ? host : null;
}
export function collectorPath(method, url) {
  const match = /^\/internal\/v1\/attempts\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/(ide|event-batches|heartbeat|checkpoint|upload-urls|download-urls|restore)$/.exec(url);
  return !!match && method === (match[1] === 'restore' ? 'GET' : 'POST');
}
function reject(res, status) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'cache-control': 'no-store' });
  res.end();
}
function collect(req, res) {
  if (!collectorPath(req.method, req.url)) return reject(res, 404);
  const auth = req.headers.authorization;
  const task = req.headers['x-task-id'];
  if (!auth || !task) return reject(res, 401);
  const size = Number(req.headers['content-length'] ?? 0);
  if (!Number.isSafeInteger(size) || size > 12 * 1024 * 1024 || req.headers['transfer-encoding']) return reject(res, 413);
  const api = request({
    hostname: 'api', port: 4000, method: req.method, path: req.url, timeout: 65000,
    headers: { authorization: auth, 'x-task-id': task, 'content-type': 'application/json', 'content-length': size },
  }, (reply) => {
    res.writeHead(reply.statusCode, {'content-type':'application/json','cache-control':'no-store'});
    reply.on('error', () => res.destroy());
    reply.pipe(res);
  });
  api.on('timeout', () => api.destroy());
  api.on('error', () => reject(res, 502));
  req.on('error', () => api.destroy());
  res.on('close', () => api.destroy());
  req.pipe(api);
}

// CONNECT 중계는 주소만 검사한다. 공급사 TLS를 종료하거나 본문을 해석하지 않는다.
async function tunnel(req, client, head) {
  client.on('error', () => client.destroy());
  const host = destination(req.url);
  if (!host) return client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  client.setTimeout(300000, () => client.destroy());
  try {
    const { address } = await lookup(host, {family: 4});
    if (nonPublic.test(address) || client.destroyed) return client.destroy();
    const server = connect({ host: address, port: 443, family: 4 });
    server.setTimeout(8000, () => server.destroy());
    const close = () => { client.destroy(); server.destroy(); };
    server.on('error', close);
    server.on('close', close);
    client.on('close', close);
    server.once('connect', () => {
      server.setTimeout(300000);
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) server.write(head);
      client.pipe(server).pipe(client);
    });
  } catch {
    client.destroy();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const collector = createTLS({
    cert: readFileSync('/run/dev-collector/server.pem'),
    key: readFileSync('/run/dev-collector/server.key'),
    minVersion: 'TLSv1.2', requestTimeout: 70000,
  }, collect);
  collector.maxConnections = 32;
  collector.listen(9443, '0.0.0.0');
  const proxy = createServer({headersTimeout: 8000}, (_req, res) => reject(res, 403));
  proxy.maxConnections = 64;
  proxy.on('connect', tunnel);
  proxy.listen(9444, '0.0.0.0');
}
