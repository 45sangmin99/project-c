import { readFile } from 'node:fs/promises';
import { request } from 'node:https';

type Method = 'GET' | 'POST' | 'DELETE';
export interface KubernetesApi {
  send(
    method: Method,
    path: string,
    body?: unknown,
  ): Promise<{ code: number; data: unknown }>;
}

// Worker의 짧은 수명 서비스 계정 토큰을 요청마다 다시 읽는다. API 오류 본문에는 Secret이 포함될 수 있다.
export class ClusterClient implements KubernetesApi {
  async send(method: Method, path: string, body?: unknown) {
    const dir = '/var/run/secrets/kubernetes.io/serviceaccount/';
    const [token, ca] = await Promise.all([
      readFile(dir + 'token', 'utf8'),
      readFile(dir + 'ca.crt'),
    ]);
    // Node는 길이가 지정되지 않은 DELETE 본문을 보내지 않는다. UID 조건까지 전달해야 한다.
    const payload =
      body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    return new Promise<{ code: number; data: unknown }>((resolve, reject) => {
      const req = request(
        {
          hostname: 'kubernetes.default.svc',
          port: 443,
          method,
          path,
          ca,
          signal: AbortSignal.timeout(7000),
          headers: {
            ...(payload ? { 'content-length': payload.length } : {}),
            authorization: 'Bearer ' + token.trim(),
            'content-type': 'application/json',
            accept: 'application/json',
          },
        },
        (res) => {
          const code = res.statusCode ?? 0;
          // 생성된 Job의 UID를 바로 사용한다. Secret 생성 결과와 오류 본문은 읽지 않는다.
          const readResponse =
            (method === 'GET' && code === 200) ||
            (method === 'POST' && code === 201 && path.endsWith('/jobs'));
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('error', reject);
          res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > 2 * 1024 * 1024)
              res.destroy(new Error('Oversized Kubernetes response'));
            else if (readResponse) chunks.push(chunk);
          });
          res.on('end', () => {
            try {
              resolve({
                code,
                data: chunks.length
                  ? JSON.parse(Buffer.concat(chunks).toString('utf8'))
                  : undefined,
              });
            } catch {
              reject(new Error('Invalid Kubernetes response'));
            }
          });
        },
      );
      req.on('error', reject);
      req.end(payload);
    });
  }
}
