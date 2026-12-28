import { Agent, request } from 'node:http';

/**
 * 브라우저처럼 연결을 다시 쓴다. fetch는 요청이 몰리면 연결을 끝없이 새로 열어, 응시자가 1,000명이면 이 컴퓨터가 쓸 수 있는
 * 포트가 바닥난다.
 */
const agent = new Agent({ keepAlive: true, maxSockets: 256 });
const TIMEOUT_MS = 15_000;

interface HttpRequest {
  readonly method: 'GET' | 'POST' | 'PUT';
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Buffer;
}

export function sendHttp(
  url: string,
  { method, headers, body }: HttpRequest,
): Promise<{ readonly status: number; readonly text: string }> {
  return new Promise((resolve, reject) => {
    const sent = request(
      url,
      {
        agent,
        method,
        headers: {
          ...headers,
          'content-length': String(body ? Buffer.byteLength(body) : 0),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            text: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    sent.on('error', reject);
    sent.end(body);
  });
}
