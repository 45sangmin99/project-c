// 응시자가 켠 서버를 찾고 응답을 읽는다. Runner 안에서만 쓴다.
import { request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readText } from './files.mjs';

const maxBody = 1024 * 1024;
const listening = '0A';

/** /proc/net/tcp에서 정해진 계정이 열어 둔 포트를 찾는다. 우리가 켠 서버는 다른 계정이라 나오지 않는다. */
export function parsePorts(text, uids) {
  return text.split('\n').slice(1).flatMap((line) => {
    const [, local, , state, , , , uid] = line.trim().split(/\s+/);
    if (state !== listening || !uids.includes(Number(uid))) return [];
    const port = parseInt(local.split(':')[1], 16);
    return port >= 1024 ? [port] : [];
  });
}
export async function listPorts(uids, read = (path) => readFile(path, 'utf8')) {
  const tables = await Promise.all(['/proc/net/tcp', '/proc/net/tcp6'].map((path) => read(path).catch(() => '')));
  return [...new Set(tables.flatMap((text) => parsePorts(text, uids)))].sort((a, b) => a - b).slice(0, 20);
}

const isText = (type) => !type || /^text\/|json|xml|javascript|x-www-form-urlencoded/i.test(type);
/** 주소 하나를 GET으로 읽는다. 다른 주소로 보내는 답은 따라가지 않고 그대로 보인다. */
export function readPage(port, path) {
  const { pathname, search } = new URL(path, 'http://localhost');
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const outgoing = request({
      host: 'localhost', port, path: pathname + search, signal: AbortSignal.timeout(15000),
      headers: { accept: '*/*', 'accept-encoding': 'identity' },
    }, (response) => {
      const chunks = [];
      let size = 0;
      const finish = () => {
        const type = response.headers['content-type'] ?? '';
        const body = Buffer.concat(chunks).subarray(0, maxBody);
        const isBinary = !isText(type) || body.includes(0);
        resolve({
          status: response.statusCode, statusText: response.statusMessage, type,
          ...(response.headers.location ? { location: response.headers.location } : {}),
          text: isBinary ? '' : body.toString('utf8'), isBinary, size, isCut: size > maxBody,
          ms: Math.round(performance.now() - started),
        });
      };
      response.on('data', (chunk) => {
        chunks.push(chunk);
        size += chunk.length;
        if (size > maxBody) {
          finish();
          response.destroy();
        }
      });
      response.on('end', finish);
      response.on('error', reject);
    });
    outgoing.on('error', reject).end();
  });
}

/** 서버가 꺼져 있을 때 권할 명령. 모르면 null이다. */
export async function startCommand(directory) {
  const read = (path) => readText(path, directory).catch(() => null);
  const manifest = await read('package.json');
  if (manifest) {
    try {
      const { scripts } = JSON.parse(manifest);
      if (typeof scripts?.dev === 'string') return 'npm run dev';
      if (typeof scripts?.start === 'string') return 'npm start';
    } catch { /* 고치는 중이라 읽지 못할 수 있다. */ }
  }
  if (await read('manage.py')) return 'python3 manage.py runserver';
  if (await read('index.html')) return 'python3 -m http.server 8000';
  return null;
}
