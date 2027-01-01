import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  LocalLink,
  runnerSocket,
  collectorSocket,
  send,
  failure,
  reason,
} from './local-link.mjs';
import { proxyRequest, proxyUpgrade } from './preview-proxy.mjs';
import { identify } from './task-identity.mjs';
import { deadlineFor } from './deadline.mjs';

const assignment = await identify();
const publicKey = createPublicKey(
  process.env.RELAY_PUBLIC_KEY.replaceAll('\\n', '\n'),
);
if (
  publicKey.asymmetricKeyType !== 'ec' ||
  publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1'
)
  throw new Error('ES256 public key required');
const spent = new Map();
function authorize(header) {
  const [scheme, token] = header?.split(' ') ?? [];
  if (scheme !== 'Bearer' || !token || token.length > 4096)
    throw failure('AUTH');
  const parts = token.split('.');
  if (parts.length !== 3) throw failure('AUTH');
  const [meta, body, signature] = parts;
  if (
    !verify(
      'sha256',
      Buffer.from(meta + '.' + body),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature, 'base64url'),
    )
  )
    throw failure('AUTH');
  const claims = JSON.parse(Buffer.from(body, 'base64url'));
  const now = Math.floor(Date.now() / 1000);
  if (
    JSON.parse(Buffer.from(meta, 'base64url')).alg !== 'ES256' ||
    claims.aud !== 'sphinx-workspace' ||
    claims.iss !== 'sphinx-relay' ||
    claims.taskId !== assignment.taskId ||
    claims.attemptId !== assignment.attemptId ||
    !['browser', 'control', 'preview'].includes(claims.kind) ||
    !Number.isInteger(claims.exp) ||
    !Number.isInteger(claims.iat) ||
    claims.exp <= now ||
    claims.iat > now + 2 ||
    claims.exp - claims.iat > 30 ||
    typeof claims.jti !== 'string' ||
    !claims.jti ||
    spent.has(claims.jti)
  )
    throw failure('AUTH');
  // 이 태스크의 단일 Gateway에서 확인과 등록 사이에 비동기 경계를 두지 않는다.
  spent.set(claims.jti, claims.exp);
  for (const [id, exp] of spent) if (exp <= now) spent.delete(id);
  return claims.kind;
}

let browser = null,
  running = false,
  paused = false,
  frozen = false,
  limit = 0,
  collectorReady = false,
  lastDuplicate,
  collectorParams;
let inputChain = Promise.resolve();
let freezing;
let activeProvider;
let disconnected=false;
const waiting = [];
let renewedAt=0;
let suspendedAt;
function suspend() {
  if (!running||frozen||paused) return;
  paused=true;
  suspendedAt=Date.now();
  void runner.call('pause').catch(()=>{browser?.close(1012,'RECONNECT')});
}
// Worker가 DB를 읽은 뒤에만 갱신한다. 통제 채널까지 끊기면 새 입력과 자식 프로세스를 함께 멈춘다.
setInterval(()=>{if(Date.now()-renewedAt>=8000)suspend()},250);
const sidecar = new LocalLink(collectorSocket, (frame) => {
  if (frame.storageUnavailable) suspend();
  if (frame.browser) send(browser, frame.browser);
});
let events = Promise.resolve();
function record(data, method='event') {
  if(!running) return;
  events = events.then(async () => {
    if (!collectorReady) {
      waiting.push({data,method});
      return;
    }
    try {
      await sidecar.call(method, data, 30000);
    } catch {
      collectorReady = false;
      waiting.push({data,method});
    }
  });
}
const runner = new LocalLink(runnerSocket, (frame) => {
  if (frame.browser) send(browser, frame.browser);
  else if (frame.raon) {
    const { id, input } = frame.raon;
    void sidecar
      .call('ide', input, 63000)
      .catch(() => null)
      .then((result) => runner.call('ide.result', { id, result }))
      .catch(() => undefined);
  } else if (frame.event) record(frame.event);
  else if (frame.direct) record(frame.direct,'direct');
});
async function initCollector(params) {
  collectorParams = params;
  limit = params.limit;
  const result = await sidecar.call('init', {
    ...params,
    working: running,
    provider:activeProvider ?? params.provider,
  });
  collectorReady = result.ready;
  if (collectorReady) for (const entry of waiting.splice(0)) record(entry.data,entry.method);
}
async function check() {
  const [info, collector] = await Promise.all([
    runner.call('check', { limit }),
    sidecar.call('health', {}, 3000).catch(() => null),
  ]);
  if (!collector?.ready) collectorReady = false;
  return {
    ...info,
    collector: collectorReady,
    connected: browser?.readyState === WebSocket.OPEN,
    duplicateAt: lastDuplicate,
    suspendedAt,
  };
}
async function freeze(args) {
  frozen = true;
  try {
    await inputChain;
    await runner.call('freeze', { ...args, limit });
    await events;
    if (waiting.length) {
      await initCollector(collectorParams);
      await events;
    }
    if (waiting.length) throw failure('COLLECTOR');
    await sidecar.call('drain', {}, 30000);
    running = false;
    return {};
  } catch (error) {
    frozen = false;
    throw error;
  } finally {
    freezing = undefined;
  }
}
async function control({ action, args = {}, collector }) {
  switch (action) {
    case 'probe':
      await initCollector(collector);
      return check();
    case 'check':
      if(args.renew===true)renewedAt=Date.now();
      return check();
    case 'restart-collector':
      await initCollector(collectorParams);
      return {};
    case 'restore': {
      const restored = await sidecar.call('restore', {}, 60000);
      if (collectorParams?.trial) await runner.call('attach', args);
      return restored;
    }
    case 'select':
      return runner.call('select', { model: args.model }, 29000);
    case 'start':
      deadlineFor(args);
      if (running && !frozen) return {};
      activeProvider=args.provider ?? (await runner.call('check',{limit})).provider;
      await sidecar.call('begin', {provider:activeProvider},60000);
      const hookDetails=collectorParams?.evidenceEnabled===true &&
        collectorParams?.cliEvidenceProviders?.includes(activeProvider)===true;
      const started = runner.call('start', { ...args, limit, hookDetails }).then(() => { running = true; });
      // Runner는 끝나기 전에 시작을 알린다. 그 알림을 보고 브라우저가 바로 보낸 입력을 거절하지 않고 기다리게 한다.
      inputChain = Promise.all([inputChain, started]).catch(() => undefined);
      await started;
      record({source:'gateway',actor:'UNKNOWN',type:args.restore?'session.restore':'session.start',content:{}});
      renewedAt=Date.now();
      suspendedAt=undefined;
      paused = false;
      frozen = false;
      return {};
    case 'pause':
      paused = true;
      await runner.call('pause');
      return {};
    case 'resume':
    case 'reopen':
      if (!args.preparation) {
        deadlineFor(args);
        await sidecar.call('continue');
      }
      await runner.call('resume', args);
      running = !args.preparation;
      renewedAt=Date.now();
      suspendedAt=undefined;
      paused = false;
      frozen = false;
      return {};
    case 'freeze':
      if (freezing) return freezing;
      if (frozen) return {};
      freezing = freeze(args);
      return freezing;
    case 'save':
      if (freezing) await freezing;
      if (!frozen) throw failure('STATE');
      return sidecar.call('save', {}, 64000);
    case 'flush':
      await events;
      if (waiting.length) await initCollector(collectorParams);
      await events;
      if(waiting.length) return {complete:false};
      return sidecar.call('flush', {}, 9500);
    case 'logout':
      frozen = true;
      running = false;
      browser?.close(1000);
      await sidecar.call('end').catch(() => undefined);
      return runner.call('logout');
    default:
      throw failure('UNKNOWN');
  }
}

function stillConnected(socket) {
  return new Promise((resolve) => {
    if (socket.readyState !== WebSocket.OPEN) {
      resolve(false);
      return;
    }
    const nonce = randomBytes(16);
    const done = (alive) => {
      clearTimeout(timer);
      socket.off('close', closed);
      socket.off('pong', pong);
      resolve(alive);
    };
    const closed = () => done(false);
    const pong = (value) => {
      if (value.equals(nonce)) done(true);
    };
    const timer = setTimeout(() => done(false), 2500);
    socket.once('close', closed);
    socket.on('pong', pong);
    socket.ping(nonce);
  });
}
let attaching = Promise.resolve();
async function attach(socket, initial) {
  if (initial.type !== 'attach' || frozen) {
    socket.close(4403);
    return;
  }
  if (browser && (await stillConnected(browser))) {
    lastDuplicate = Date.now();
    record({
      source: 'gateway',
      actor: 'USER',
      type: 'connection.duplicate',
      content: {},
    });
    browser?.close(4409, 'DUPLICATE');
    socket.close(4409, 'DUPLICATE');
    browser = null;
    return;
  }
  browser?.terminate();
  if (socket.readyState !== WebSocket.OPEN) return;
  browser = socket;
  if(disconnected && running && !frozen)
    record({source:'gateway',actor:'UNKNOWN',type:'connection.restored',content:{}});
  disconnected=false;
  socket.once('close', () => {
    if(browser!==socket) return;
    browser=null;
    if(running && !frozen){
      disconnected=true;
      record({source:'gateway',actor:'UNKNOWN',type:'connection.lost',content:{}});
    }
  });
  send(socket, { type: 'auth.ok' });
  socket.on('message', (raw) => {
    // 이미 받은 편집은 저장하기 전에 반영하고, 동결 이후 도착한 입력만 거절한다.
    const trial = collectorParams?.trial === true;
    if (trial && (browser !== socket || frozen || paused)) {
      send(socket, { type: 'error', code: 'STATE', retryable: true });
      return;
    }
    let input;
    inputChain = inputChain
      .then(async () => {
        if (!trial && (browser !== socket || frozen || paused)) throw failure('STATE');
        input = JSON.parse(raw.toString());
        const login=input.type?.startsWith('login.') ||
          (['terminal.input','terminal.resize'].includes(input.type)&&input.data?.terminal==='login');
        if (!running && !login) throw failure('STATE');
        await runner.call('input', input, 35000);
      })
      .catch((err) =>
        // 파일을 여러 개 열 수 있으므로 어느 요청이 실패했는지 함께 알린다.
        send(socket, { type: 'error', code: reason(err), retryable: true, requestId: input?.requestId }),
      );
  });
  await runner.call('attach', {
    history: initial.history,
    sessions: initial.sessions,
    model: initial.model,
  });
}
/** 미리보기 접속권과 포트를 확인한다. 응시자가 켠 서버가 아니면 잇지 않는다. */
async function previewTarget(request) {
  if (authorize(request.headers.authorization) !== 'preview') throw failure('AUTH');
  if (!running || paused || frozen) throw failure('STATE');
  const port = Number(request.headers['x-sphinx-preview']);
  const { ports } = await runner.call('ports', {}, 3000);
  if (!ports.includes(port)) throw failure('PORT');
  return { port, origin: request.headers['x-sphinx-origin'], frame: request.headers['x-sphinx-frame'] };
}
const server = createServer((request, response) => {
  if (!request.headers['x-sphinx-preview']) {
    response.writeHead(404).end();
    return;
  }
  void previewTarget(request).then(
    (target) => proxyRequest(request, response, target),
    (error) => response.writeHead(reason(error) === 'PORT' ? 502 : 403).end(),
  );
});
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 16 * 1024 * 1024,
  perMessageDeflate: false,
});
server.on('upgrade', (request, network, head) => {
  if (request.headers['x-sphinx-preview']) {
    network.on('error', () => network.destroy());
    void previewTarget(request).then(
      (target) => proxyUpgrade(request, network, head, target),
      () => network.destroy(),
    );
    return;
  }
  try {
    if (request.url !== '/gateway' || request.headers.origin)
      throw failure('AUTH');
    const kind = authorize(request.headers.authorization);
    // 미리보기 접속권으로 입력이나 통제 통로를 열 수 없다.
    if (kind === 'preview') throw failure('AUTH');
    wss.handleUpgrade(request, network, head, (socket) => {
      socket.on('error', () => socket.terminate());
      const timer = setTimeout(() => socket.terminate(), 15000);
      socket.once('message', (raw) => {
        clearTimeout(timer);
        let frame;
        try {
          frame = JSON.parse(raw.toString());
        } catch {
          socket.terminate();
          return;
        }
        if (kind === 'browser') {
          attaching = attaching
            .then(() => attach(socket, frame))
            .catch(() => socket.close(1011));
        } else {
          void control(frame).then(
            (data) =>
              send(socket, {
                type: 'control.result',
                ok: true,
                data: data ?? {},
              }),
            (error) =>
              send(socket, {
                type: 'control.result',
                ok: false,
                code: reason(error),
              }),
          );
        }
      });
    });
  } catch {
    network.destroy();
  }
});
server.listen(8787, '0.0.0.0');
