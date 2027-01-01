// 공식 CLI의 표준 입력만 읽는다. HOME, 사용자 설정, 대화 파일을 읽지 않는다.
import { createConnection } from 'node:net';
import { hookSocket, responseFor, signalFor } from './hook-signal.mjs';

async function readHook() {
  const parts = [];
  let total = 0;
  for await (const part of process.stdin) {
    total += part.length;
    if (total <= 4 * 1024 * 1024) parts.push(part);
  }
  if (!total || total > 4 * 1024 * 1024) return null;
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
function send(hook, provider) {
  return new Promise((resolve) => {
    const socket = createConnection(hookSocket);
    socket.setTimeout(1000, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.once('close', resolve);
    // 실행기가 해당 공급사의 상세 기록을 허용한 경우만 본문을 읽어 정제한다.
    socket.once('data', (choice) => {
      const signal=signalFor(hook,provider,choice.toString()===provider);
      socket.end(signal ? JSON.stringify(signal) : '');
    });
  });
}

const [, , provider = 'antigravity', model] = process.argv;
let response = {};
try {
  const hook = await readHook();
  if (!hook) throw new Error('INPUT');
  response = responseFor(hook, provider, model);
  if (!Object.keys(response).length) await send(hook,provider);
} catch {
  // 원문이나 파싱 예외는 출력하지 않는다. 개인 CLI는 잘못된 요청에서 진행하지 않는다.
  if (provider !== 'antigravity') process.exitCode = 2;
}
process.stdout.write(JSON.stringify(response) + '\n');
