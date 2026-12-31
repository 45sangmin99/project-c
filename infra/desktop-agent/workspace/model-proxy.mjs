// Pi의 모델 요청을 API 서버로 넘긴다. 게이트웨이 주소와 키는 API 서버에만 있고 이 컨테이너에는 없다.
// 응시자의 명령도 이 주소를 부를 수 있다. 그래도 모델, 사용량과 응시 상태는 API 서버가 다시 확인한다.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const modelPort = 8790;
const endpoints = ['chat/completions', 'responses', 'messages'];
const maxBody = 12 * 1024 * 1024;
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

function reject(response, status, message) {
  if (response.headersSent) return response.destroy();
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ error: { message, type: 'proxy_error' } }));
}

/**
 * send는 (경로, { body, headers, signal })를 받아 API 서버의 Response를 돌려준다.
 * Pi가 번호를 붙이지 않은 요청은 onUnlinked로 알린다. 대화 압축이거나 누군가 이 주소를 직접 부른 것이다.
 */
export function serveModel({ send, isOpen, onUnlinked, port = modelPort }) {
  const server = createServer(async (request, response) => {
    const endpoint = request.url.replace(/^\/v1\//, '');
    if (request.method !== 'POST' || !endpoints.includes(endpoint)) return reject(response, 404, 'not found');
    if (!isOpen()) return reject(response, 403, 'attempt is not running');
    const stopped = new AbortController();
    const given = request.headers['x-sphinx-call'];
    const callId = uuid.test(given) ? given : randomUUID();
    const started = Date.now();
    response.once('close', () => {
      stopped.abort();
      if (callId !== given)
        onUnlinked({ callId, status: response.statusCode, durationMs: Date.now() - started });
    });
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > maxBody) return reject(response, 413, 'request too large');
        chunks.push(chunk);
      }
      const upstream = await send('model/' + endpoint, {
        body: Buffer.concat(chunks),
        headers: { 'x-sphinx-call': callId },
        signal: stopped.signal,
      });
      response.writeHead(upstream.status, {
        'content-type': upstream.headers.get('content-type') ?? 'application/json',
      });
      if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), response);
      else response.end();
    } catch {
      reject(response, 502, 'model connection failed');
    }
  });
  server.listen(port, '127.0.0.1');
  return server;
}
