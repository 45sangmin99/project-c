// 내 컴퓨터에서 풀이 화면을 눌러 보기 위한 서버다. 컨테이너 안에서 실제 Gateway, Runner, Sidecar를 켜고
// NestJS의 응시 API와 중계, 저장소, 모델만 대신한다. AWS, DB, 로그인을 쓰지 않으므로 배포하면 안 된다.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { once } from 'node:events';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { join, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { workspaceAuth, workspaceInput } from '@project-c/contracts';
import WebSocket, { WebSocketServer } from 'ws';
import { fakeGateway } from '../fake-gateway.mjs';
import { answer } from './model-script.mjs';

const seconds = Number(process.env.STUDIO_SECONDS ?? 5400);
const remote = process.env.STUDIO_MODEL_URL;
const model = remote ? process.env.STUDIO_MODEL : 'fake-model';
const models = remote ? null : await fakeGateway(answer);
const samples = new URL('./files/', import.meta.url).pathname;
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const sha = (data) => createHash('sha256').update(data).digest('hex');
const read = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
};

/* ---------- 사이드카가 부르는 내부 API ---------- */
execFileSync('openssl', [
  'req', '-x509', '-nodes', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-days', '1',
  '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', '/tmp/local.key', '-out', '/tmp/local.crt',
], { stdio: 'ignore' });
const cert = readFileSync('/tmp/local.crt', 'utf8');
let attempt;
const internal = createSecureServer({ cert, key: readFileSync('/tmp/local.key') }, async (request, response) => {
  const bytes = await read(request);
  const name = request.url.split('/').at(-1);
  const { objects } = attempt;
  if (request.url.startsWith('/objects/')) {
    if (request.method === 'PUT') objects.set(name, bytes);
    response.end(objects.get(name));
    return;
  }
  if (request.headers.authorization !== 'Bearer ' + attempt.token) {
    response.writeHead(403).end();
    return;
  }
  if (request.url.includes('/model/')) {
    const endpoint = request.url.split('/model/')[1];
    const upstream = await fetch((remote ?? models.url) + '/' + endpoint, {
      method: 'POST', body: bytes,
      headers: {
        'content-type': 'application/json',
        ...(process.env.STUDIO_MODEL_KEY ? { authorization: 'Bearer ' + process.env.STUDIO_MODEL_KEY } : {}),
      },
    });
    response.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') ?? 'application/json' });
    for await (const chunk of upstream.body) response.write(chunk);
    response.end();
    return;
  }
  const input = bytes.length ? JSON.parse(bytes.toString()) : {};
  const reply = (value) => response.end(JSON.stringify(value));
  switch (name) {
    case 'heartbeat':
      return reply({ missing: [] });
    case 'restore':
      return reply({ files: attempt.starter });
    case 'download-urls':
    case 'upload-urls':
      return reply(Object.fromEntries(input.hashes.map((hash) => [hash, internalUrl + '/objects/' + hash])));
    case 'checkpoint':
      attempt.saved = input.files;
      return reply({ valid: true });
    case 'event-batches':
      attempt.events.push(...input.events);
      return reply({ batchNumber: input.batchNumber, acceptedThrough: input.events.at(-1).sequence, missing: [] });
    case 'ide':
      return reply({ reply: '로컬에서는 라온을 부르지 않습니다. Pi를 골라 주세요.', edits: [] });
    default:
      response.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await once(internal, 'listening');
const internalUrl = 'https://127.0.0.1:' + internal.address().port;

/* ---------- 응시 하나의 실행 환경 ---------- */
function clear(folder) {
  for (const name of readdirSync(folder)) rmSync(join(folder, name), { recursive: true, force: true });
}
/** recovered를 넣으면 컨테이너가 바뀐 것처럼, 저장본의 파일만으로 같은 응시를 이어 연다. */
async function open(recovered) {
  if (attempt) {
    clearInterval(attempt.renew);
    for (const child of attempt.children) child.kill('SIGKILL');
    // Runner가 켠 AI와 터미널도 남기지 않는다.
    for (const user of ['agent', 'candidate']) {
      try { execFileSync('pkill', ['-KILL', '-u', user]); } catch { /* 남은 것이 없다. */ }
    }
    await delay(300);
  }
  for (const folder of ['/workspace', '/worktrees', '/home/agent', '/home/candidate', '/run/sphinx', '/run/collector'])
    try { clear(folder); } catch { /* 아직 없는 폴더다. */ }
  const objects = recovered?.objects ?? new Map();
  const starter = recovered?.saved ?? readdirSync(samples, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      const data = readFileSync(path);
      objects.set(sha(data), data);
      return { path: relative(samples, path), size: data.length, sha256: sha(data) };
    });
  const next = {
    id: recovered?.id ?? randomUUID(), task: randomUUID(), token: randomBytes(32).toString('base64url'),
    state: 'PREPARING', objects, starter, events: recovered?.events ?? [], tickets: new Set(), children: [], saved: [],
  };
  attempt = next;
  const assignment = { ATTEMPT_ID: next.id, POD_UID: next.task, GENERATION: '1' };
  const start = (component, env, account = {}) => {
    const child = spawn(process.execPath, ['workspace/' + component + '.mjs'], {
      env: { PATH: process.env.PATH, ...assignment, ...env }, ...account, stdio: ['ignore', 'inherit', 'inherit'],
    });
    child.on('exit', (code) => attempt === next && console.error(`${component} 종료 ${code}`));
    next.children.push(child);
  };
  start('gateway', { RELAY_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }).toString() }, { uid: 10001, gid: 10000 });
  start('sidecar', { COLLECTOR_TOKEN: next.token, INTERNAL_API_ORIGIN: internalUrl, INTERNAL_API_CA: cert });
  start('runner', {
    WORKSPACE_PROVIDER: 'choice',
    WORKSPACE_PI: JSON.stringify({ api: process.env.STUDIO_MODEL_API ?? 'openai-completions', models: [{ id: model, reasoning: true, input: ['text', 'image'] }] }),
  });
  for (let tries = 0; tries < 300 && attempt === next; tries++) {
    const ready = await control('probe').then((result) => result.collector, () => false);
    if (ready) {
      next.state = 'READY';
      next.prepareUntil = Date.now() + 5 * 60_000;
      if (recovered) await actions.start({ provider: recovered.provider, model: recovered.model });
      next.isOpen = true;
      return;
    }
    await delay(200);
  }
}
function passFor(kind) {
  const now = Math.floor(Date.now() / 1000);
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = part({ alg: 'ES256' }) + '.' + part({
    aud: 'sphinx-workspace', iss: 'sphinx-relay', taskId: attempt.task, attemptId: attempt.id,
    kind, jti: randomUUID(), iat: now, exp: now + 30,
  });
  return 'Bearer ' + body + '.' + sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}
function connect(kind) {
  const socket = new WebSocket('ws://127.0.0.1:8787/gateway', { headers: { authorization: passFor(kind) } });
  socket.on('error', () => undefined);
  return socket;
}
async function control(action, args = {}) {
  const socket = connect('control');
  try {
    await once(socket, 'open', { signal: AbortSignal.timeout(3000) });
    socket.send(JSON.stringify({
      action, args,
      ...(action === 'probe'
        ? { collector: { sequence: 0, batchNumber: 0, limit: 100 * 1024 * 1024, generation: 1, evidenceEnabled: true, cliEvidenceProviders: ['codex', 'claude', 'antigravity', 'pi'] } }
        : {}),
    }));
    const [raw] = await once(socket, 'message', { signal: AbortSignal.timeout(65000) });
    const result = JSON.parse(raw);
    if (!result.ok) throw Object.assign(new Error(result.code), { code: result.code });
    return result.data;
  } finally {
    socket.terminate();
  }
}

/* ---------- 브라우저가 부르는 API ---------- */
const time = (value) => (value ? new Date(value).toISOString() : null);
const status = () => ({
  attemptId: attempt.id, problemId: 'local-studio', problemVersionId: null, state: attempt.state,
  evidenceEnabled: true, loginReady: attempt.state !== 'PREPARING', prepareUntil: time(attempt.prepareUntil),
  extended: Boolean(attempt.extended), deadlineAt: time(attempt.deadlineAt), pausedAt: null, faultAt: null,
  serverTime: time(Date.now()), provider: attempt.provider ?? null, model: attempt.model ?? null,
  submissionId: attempt.submissionId ?? null, fallbackAt: null, logsIncomplete: false, notice: null,
  submissionLimit: 100 * 1024 * 1024, generation: 1, preparing: null, pinnedProblem,
});
async function choose(provider) {
  const socket = connect('browser');
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'attach', history: [] }));
  await once(socket, 'message');
  socket.send(JSON.stringify({ type: 'login.choose', data: { provider } }));
  await delay(300);
  socket.close();
}
const messages = {
  BUSY: 'AI가 작업 중입니다. 중단하려면 확인해 주세요.',
  README: 'README의 빌드, 실행, 패키지 안내를 확인해 주세요.',
  OVERSIZE: '제출 파일 용량을 줄여 주세요.',
};
async function finish(state) {
  clearInterval(attempt.renew);
  await control('save');
  await control('flush');
  attempt.state = state;
  await control('logout').catch(() => undefined);
}
const actions = {
  enter: () => undefined,
  async start({ provider, model: chosen }) {
    // 새로 켠 실행기는 AI를 고르기 전이다. 이어 풀 때는 앞에서 고른 것을 다시 건다.
    if (attempt.starter.some(({ path }) => path.startsWith('.sphinx/'))) await choose(provider);
    await control('select', { model: chosen });
    attempt.deadlineAt = Date.now() + seconds * 1000;
    await control('start', { model: chosen, provider, deadlineAt: time(attempt.deadlineAt) });
    const mine = attempt;
    mine.renew = setInterval(() => void control('check', { renew: true }).catch(() => undefined), 2000);
    Object.assign(mine, { provider, model: chosen, state: 'RUNNING' });
    setTimeout(() => {
      if (attempt === mine && mine.state === 'RUNNING')
        void control('freeze', { manual: false }).then(() => finish('SUBMITTED')).catch(console.error);
    }, seconds * 1000 + 500);
  },
  async submit(choice) {
    await control('freeze', { ...choice, manual: true });
    attempt.submissionId = randomUUID();
    await finish('SUBMITTED');
  },
  extend: () => { attempt.extended = true; attempt.prepareUntil = Date.now() + 5 * 60_000; },
  leave: () => { attempt.state = 'AWAY'; },
  resume: () => { attempt.state = 'RUNNING'; },
  async abandon() {
    clearInterval(attempt.renew);
    await control('logout').catch(() => undefined);
    attempt.state = 'ABANDONED';
  },
};
// 문제의 조건은 담당자에게 물어야 안다. STAFF=none이면 질문할 사람이 없는 문제로 연다.
const people = process.env.STAFF === 'none' ? [] : [
  {
    id: 'desk', name: '김서연', team: '대출 담당', role: '반납과 안내 대상',
    opening: [
      { text: '안녕하세요, 대출 담당 김서연입니다.' },
      { text: '이미 돌려주신 분께도 안내가 간다는 문의가 많아요.' },
      { file: 'data/loans.csv', note: '대출 자료' },
    ],
  },
  { id: 'office', name: '이준호', team: '운영팀', role: '문자를 보내는 시간' },
];
const conditions = [
  ['반납,돌려', '반납한 날이 적혀 있으면 이미 돌려받은 책이에요. 연체 안내를 보내면 안 됩니다.', 'desk'],
  ['여러,한 번에,묶', '한 분이 여러 권을 늦으셨으면 문자는 하루에 한 통만 보내 주세요.', 'desk'],
  ['언제,시간,몇 시', '문자는 오전 10시에 보내고, 휴관일인 월요일에는 보내지 않아요.', 'office'],
];
const staffReply = (text, person = 'desk') => {
  const [, answer, owner] = conditions.find(([topics]) => topics.split(',').some((topic) => text.includes(topic))) ?? [];
  if (!answer) return '확인하려는 업무 조건을 구체적으로 질문해 주세요.';
  const { team, name } = people.find(({ id }) => id === owner);
  return owner === person ? answer : `그건 제가 정확히 몰라요. ${team} ${name} 님에게 물어봐 주세요.`;
};
const pinnedProblem = {
  title: '연체 안내 보내기', client: '마을도서관', number: 1,
  request: '반납일이 지난 책을 찾아 안내 문자를 만듭니다. 이미 돌려준 분께도 문자가 간다는 문의가 들어와 고치려고 합니다.',
  staff: people,
  deliverables: [
    { label: '고친 코드', paths: ['src/overdue.js'] },
    { label: '반납한 책의 테스트', paths: ['test/'], exclude: ['test/overdue.test.js'] },
    { label: '판단 기록', paths: ['docs/decisions.md'] },
  ],
};

/* ---------- 미리보기 ---------- */
// 실제 서버처럼 풀이 화면과 다른 주소에서만 연다. 브라우저는 *.localhost를 이 컴퓨터로 보낸다.
const previewOrigin = (port, host) => `http://p${port}-${attempt.id}.${host}`;
const previewPort = (request) => {
  const [, port, id] = /^p(\d+)-([a-f0-9-]{36})\.localhost(?::\d+)?$/.exec(request.headers.host ?? '') ?? [];
  return id === attempt.id ? port : null;
};
function openPreview(request, extra = {}) {
  const { authorization, ...headers } = request.headers;
  return httpRequest({
    host: '127.0.0.1', port: 8787, method: request.method, path: request.url,
    headers: {
      ...headers, ...extra, authorization: passFor('preview'), ...(authorization ? { 'x-sphinx-authorization': authorization } : {}),
      'x-sphinx-preview': previewPort(request), 'x-sphinx-origin': 'http://' + request.headers.host, 'x-sphinx-frame': 'http://localhost:*',
    },
  });
}

const ended = ['SUBMITTED', 'ABANDONED'];
const server = createServer(async (request, response) => {
  if (previewPort(request)) {
    const upstream = openPreview(request);
    upstream.on('response', (answer) => {
      response.writeHead(answer.statusCode, answer.statusMessage, answer.headers);
      answer.pipe(response);
    });
    upstream.on('error', () => response.destroy());
    request.pipe(upstream);
    return;
  }
  const url = new URL(request.url, 'http://localhost');
  const reply = (value, code = 200) => {
    response.writeHead(code, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  };
  const refuse = (code, message, http = 409) => reply({ code, message, retryable: false }, http);
  try {
    const bytes = await read(request);
    const body = bytes.length ? JSON.parse(bytes.toString()) : {};
    if (url.pathname === '/dev/events') return reply(attempt.events);
    if (url.pathname === '/dev/reset') {
      await open();
      return reply({ attemptId: attempt.id });
    }
    if (url.pathname === '/dev/recover') {
      await control('freeze', { manual: false });
      await control('save');
      await control('flush');
      await open(attempt);
      return reply({ state: attempt.state, files: attempt.starter.length });
    }
    const [id, action] = url.pathname.replace('/api/v1/attempts', '').split('/').slice(1);
    if (!url.pathname.startsWith('/api/v1/attempts')) return refuse('NOT_FOUND', '로컬 서버에 없는 주소입니다.', 404);
    if (!id) {
      if (ended.includes(attempt.state)) await open();
      return reply({ attemptId: attempt.id, state: attempt.state });
    }
    if (id !== attempt.id) return refuse('NOT_FOUND', '이미 끝난 응시입니다. 주소에서 attempt를 지우고 다시 여세요.', 404);
    if (!action) return reply(status());
    if (action === 'tickets') {
      const ticket = randomBytes(32).toString('base64url');
      attempt.tickets.add(ticket);
      const { host } = new URL(request.headers.origin ?? 'http://localhost:3000');
      return reply({ wsUrl: `ws://${host}/ws/v1/attempts/${id}`, ticket, expiresAt: time(Date.now() + 30_000) });
    }
    if (action === 'submission') {
      const path = url.searchParams.get('path');
      if (!path) return reply({ files: attempt.saved, warnings: [] });
      const file = attempt.saved.find((item) => item.path === path);
      return file ? reply({ path, text: attempt.objects.get(file.sha256).toString() }) : refuse('NOT_FOUND', '파일이 없습니다.', 404);
    }
    if (!Object.hasOwn(actions, action)) return refuse('NOT_FOUND', '로컬 서버에서는 지원하지 않습니다.', 404);
    await actions[action](body);
    return reply(action === 'submit' ? { attemptId: attempt.id, state: attempt.state } : status());
  } catch (error) {
    return refuse(error.code ?? 'LOCAL', messages[error.code] ?? '로컬 서버에서 처리하지 못했습니다.');
  }
});
const sockets = new WebSocketServer({ noServer: true, perMessageDeflate: false });
server.on('upgrade', (request, stream, head) => {
  if (previewPort(request)) {
    const upstream = openPreview(request, { connection: 'Upgrade', upgrade: request.headers.upgrade });
    stream.on('error', () => stream.destroy());
    upstream.on('error', () => stream.destroy());
    upstream.on('response', () => stream.destroy());
    upstream.on('upgrade', (answer, other) => {
      const lines = answer.rawHeaders.flatMap((name, i) => (i % 2 ? [] : [name + ': ' + answer.rawHeaders[i + 1]]));
      stream.write(['HTTP/1.1 101 Switching Protocols', ...lines].join('\r\n') + '\r\n\r\n');
      other.on('error', () => stream.destroy()).pipe(stream).pipe(other);
    });
    upstream.end();
    return;
  }
  // 실제 서버처럼 준비와 복구가 끝난 뒤에만 브라우저를 받는다.
  if (request.url !== '/ws/v1/attempts/' + attempt.id || !attempt.isOpen) return stream.destroy();
  sockets.handleUpgrade(request, stream, head, (browser) => {
    browser.once('message', async (raw) => {
      const auth = workspaceAuth.safeParse(JSON.parse(raw.toString()));
      if (!auth.success || !attempt.tickets.delete(auth.data.ticket)) return browser.close(4403, 'TICKET');
      const gateway = connect('browser');
      const sent = [];
      gateway.on('message', (data) => {
        const text = data.toString();
        // 화면에 뜬 오류가 어느 입력 때문인지 바로 알 수 있게 마지막 입력을 함께 적는다.
        if (text.startsWith('{"type":"error"')) console.error('거절', text, '마지막 입력', sent.slice(-4).join(', '));
        browser.send(text);
      });
      gateway.on('close', (code) => browser.close(code === 4409 ? 4409 : 1012));
      browser.on('close', () => gateway.close());
      browser.on('message', (data) => {
        // 실제 중계 서버처럼 계약에 맞는 입력만 넘긴다.
        const input = workspaceInput.safeParse(JSON.parse(data.toString()));
        if (!input.success) return console.error('계약에 맞지 않는 입력', data.toString().slice(0, 300));
        const message = input.data;
        sent.push(message.type);
        if (message.type === 'preview.open') {
          const { requestId, data: { port } } = message;
          // PREVIEW=off이면 도메인을 설정하지 않은 서버처럼 답한다.
          const url = process.env.PREVIEW === 'off' ? null : previewOrigin(port, 'localhost:' + (process.env.PUBLIC_PORT ?? 4000));
          browser.send(JSON.stringify({ type: 'preview.result', requestId, ok: true, data: { url } }));
          return;
        }
        gateway.send(JSON.stringify(message.type === 'staff.send'
          ? { ...message, data: { ...message.data, reply: staffReply(message.data.text, message.data.person) } }
          : message));
      });
      await once(gateway, 'open').catch(() => browser.close(1012));
      gateway.send(JSON.stringify({ type: 'attach', history: [], model: attempt.model }));
    });
  });
});
await open();
server.listen(4000, '0.0.0.0', () =>
  console.log(`응시 ${attempt.id} 준비됨. 웹에서 /prototype/studio 를 여세요. 모델: ${model}`));
