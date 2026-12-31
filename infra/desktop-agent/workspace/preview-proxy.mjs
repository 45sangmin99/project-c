// 별도 도메인으로 연 미리보기를 응시자의 서버로 잇는다. Gateway 안에서만 쓴다.
import { request as open } from 'node:http';

const hop = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade',
]);
const localPattern = (port) => new RegExp(`^https?://(?:localhost|127\\.0\\.0\\.1|\\[::1\\]):${port}(?=/|$)`, 'i');

/** 개발 서버는 자기 주소로 온 요청만 받는 경우가 많아, 응시자의 컴퓨터에서 연 것처럼 바꾼다. */
export function requestHeaders(headers, { port, origin }) {
  const local = 'http://localhost:' + port;
  const result = {};
  for (const [name, value] of Object.entries(headers))
    if (!hop.has(name) && !/^x-(sphinx|forwarded)-|^(forwarded|authorization)$/.test(name)) result[name] = value;
  // 중계에 쓴 접속권은 넘기지 않고, 응시자의 앱이 보낸 것만 되돌린다.
  if (headers['x-sphinx-authorization']) result.authorization = headers['x-sphinx-authorization'];
  if (result.origin === origin) result.origin = local;
  if (result.referer?.startsWith(origin + '/')) result.referer = local + result.referer.slice(origin.length);
  result.host = 'localhost:' + port;
  return result;
}

/** 풀이 화면의 칸 안에서 열리게 하고, 다른 주소에 영향을 주는 설정은 뺀다. */
export function responseHeaders(headers, { port, origin, frame }) {
  const result = {};
  for (const [name, value] of Object.entries(headers))
    if (!hop.has(name) && !['strict-transport-security', 'alt-svc', 'x-frame-options', 'referrer-policy', 'content-security-policy', 'set-cookie'].includes(name))
      result[name] = value;
  const policies = (headers['content-security-policy'] ?? '').split(',').map((policy) =>
    policy.split(';').map((rule) => rule.trim()).filter((rule) => rule && !/^frame-ancestors\b/i.test(rule)).join('; ')).filter(Boolean);
  result['content-security-policy'] = [...policies, 'frame-ancestors ' + frame];
  // 주소를 아는 사람은 미리보기를 볼 수 있으므로 다른 사이트에 주소를 알리지 않는다.
  result['referrer-policy'] = 'same-origin';
  result['x-robots-tag'] = 'noindex';
  if (result.location) result.location = result.location.replace(localPattern(port), '') || '/';
  if (headers['set-cookie']) {
    const isSecure = origin.startsWith('https:');
    result['set-cookie'] = headers['set-cookie'].map((cookie) => {
      const parts = cookie.split(';').map((part) => part.trim()).filter((part, index) =>
        index === 0 || !(isSecure ? /^(domain|samesite|secure|partitioned)\b/i : /^domain\b/i).test(part));
      // 풀이 화면과 다른 사이트의 칸 안에서도 응시자 앱의 로그인이 남게 한다.
      return [...parts, ...(isSecure ? ['Secure', 'SameSite=None', 'Partitioned'] : [])].join('; ');
    });
  }
  return result;
}

const offPage = '<!doctype html><meta charset="utf-8"><title>서버가 꺼져 있습니다</title><p style="font:15px sans-serif;padding:24px">서버에 연결하지 못했습니다. 터미널에서 서버가 켜져 있는지 확인해 주세요.</p>';
const connect = (request, target) => open({
  host: 'localhost', port: target.port, method: request.method, path: request.url,
  headers: requestHeaders(request.headers, target),
});

export function proxyRequest(request, response, target) {
  const upstream = connect(request, target);
  upstream.on('response', (answer) => {
    response.writeHead(answer.statusCode, answer.statusMessage, responseHeaders(answer.headers, target));
    answer.pipe(response);
    answer.on('error', () => response.destroy());
  });
  upstream.on('error', () => {
    if (response.headersSent) return response.destroy();
    response.writeHead(502, responseHeaders({ 'content-type': 'text/html; charset=utf-8' }, target));
    response.end(offPage);
  });
  response.on('close', () => upstream.destroy());
  request.pipe(upstream);
}

/** 파일을 고치면 화면을 새로 그리는 개발 서버의 WebSocket도 잇는다. */
export function proxyUpgrade(request, socket, head, target) {
  const upstream = open({
    host: 'localhost', port: target.port, path: request.url,
    headers: { ...requestHeaders(request.headers, target), connection: 'Upgrade', upgrade: request.headers.upgrade },
  });
  const close = () => {
    socket.destroy();
    upstream.destroy();
  };
  socket.on('error', close);
  upstream.on('error', close);
  upstream.on('response', close);
  upstream.on('upgrade', (answer, stream, rest) => {
    const lines = [`HTTP/1.1 101 ${answer.statusMessage}`];
    for (let i = 0; i < answer.rawHeaders.length; i += 2) lines.push(answer.rawHeaders[i] + ': ' + answer.rawHeaders[i + 1]);
    socket.write(lines.join('\r\n') + '\r\n\r\n');
    if (rest.length) socket.write(rest);
    if (head.length) stream.write(head);
    stream.on('error', close).on('close', () => socket.destroy());
    socket.on('close', () => stream.destroy());
    stream.pipe(socket).pipe(stream);
  });
  upstream.end();
}
