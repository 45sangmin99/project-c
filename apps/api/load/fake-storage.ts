import { createServer, type Server } from 'node:http';

/** S3 대신 파일의 크기만 기억한다. 저장소의 속도는 재지 않는다. */
export async function startFakeStorage(port: number): Promise<Server> {
  const sizes = new Map<string, number>();
  const server = createServer((request, response) => {
    const key = (request.url ?? '').split('?')[0];
    if (request.method === 'PUT') {
      let size = 0;
      request.on('data', (chunk: Buffer) => {
        size += chunk.length;
      });
      request.on('end', () => {
        sizes.set(key, size);
        response.writeHead(200, { etag: '"0"' }).end();
      });
      return;
    }
    const size = sizes.get(key);
    if (size === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-length': size, etag: '"0"' }).end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}
