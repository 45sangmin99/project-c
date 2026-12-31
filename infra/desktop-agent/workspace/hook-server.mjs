import { createServer } from 'node:net';
import { once } from 'node:events';
import { chmod, chown, mkdir, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { hookSocket, eventFor } from './hook-signal.mjs';

export async function listenForHooks(record, uid, path = hookSocket, detailProvider = () => null) {
  await mkdir(dirname(path), { recursive: true, mode: 0o711 });
  await rm(path, { force: true });
  const server = createServer((socket) => {
    let data = '';
    socket.setTimeout(1500, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.setEncoding('utf8');
    const selected=detailProvider();
    socket.write(selected ?? '-');
    socket.on('data', (part) => {
      if (data.length + part.length > (selected ? 800000 : 512)) {
        data = '';
        socket.destroy();
        return;
      }
      data += part;
    });
    socket.once('end', () => {
      try {
        const signal = JSON.parse(data);
        const details = !!selected && selected===signal.provider && selected===detailProvider();
        const event = eventFor(signal,details);
        const scope=details && /^[a-f0-9]{64}$/.test(signal.scope) ? signal.scope : undefined;
        if (event) record(event, signal.provider,scope);
      } catch {
        // 잘못된 패킷의 내용은 로그에 남기지 않는다.
      }
    });
  });
  server.maxConnections = 16;
  server.listen(path);
  await once(server, 'listening');
  await chmod(path, 0o600);
  await chown(path, uid, -1);
  return server;
}
