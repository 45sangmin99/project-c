import { access, readFile, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { Raon } from './raon.mjs';
import { clean } from './privacy.mjs';
import {
  details,
  edit,
  initRoot,
  list,
  readText,
  remove,
  root,
} from './files.mjs';
import { failure, listen, runnerSocket } from './local-link.mjs';
import { Terminals, shellUid } from './terminal.mjs';

process.umask(0o002);
await initRoot();
let started = false,
  paused = false,
  frozen = false,
  deadlineAt = 0,
  limit = 0,
  ready = false;
let writes = Promise.resolve();
const previous = [];
const emit = (payload) => broadcast({ browser: payload });
const record = (event) =>
  broadcast({
    event: {
      ...event,
      content: clean(event.content),
      timestamp: new Date().toISOString(),
    },
  });
const agent = new Raon(emit, record, (raon) => broadcast({ raon }), {
  list: async () => (await list(limit)).files,
  read: readText,
  edit: async (path, text) => {
    const hash = await edit(path, text);
    broadcast({ direct: { path, hash, actor: 'AI' } });
  },
  running: () => started && !paused && !frozen && Date.now() < deadlineAt,
});
const terminals = new Terminals(emit, record);
const requests = new Map();
const staff = [];

function sync() {
  emit({
    type: 'session.state',
    state: frozen
      ? 'FROZEN'
      : paused
        ? 'PAUSED'
        : started
          ? 'RUNNING'
          : 'READY',
    loginReady: true,
    history: previous,
    staff,
    ...agent.sync(),
    ...terminals.state(),
  });
}
async function signalChildren(signal) {
  // 응시자의 셸 계정에 속한 프로세스만 제어한다.
  const processes = (await readdir('/proc')).filter((pid) => /^\d+$/.test(pid));
  await Promise.all(
    processes.map(async (pid) => {
      const status = await readFile('/proc/' + pid + '/status', 'utf8').catch(
        () => '',
      );
      const uid = Number(status.match(/^Uid:\s+(\d+)/m)?.[1]);
      if (uid !== shellUid) return;
      try {
        process.kill(Number(pid), signal);
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }),
  );
}

async function stopWriters() {
  if (agent.active) {
    try {
      agent.cancel(agent.active.id);
    } catch {
      /* 이미 끊어진 작업은 재실행하지 않는다. */
    }
    for (let i = 0; i < 15 && agent.active; i++) await delay(100);
  }
  terminals.close('bash');

  await signalChildren('SIGTERM');
  await delay(150);
  await signalChildren('SIGKILL');
  await writes;
}
async function freeze(args) {
  if (frozen) {
    await freezeJob;
    return;
  }
  if (args.manual && agent.active && !args.stopActiveRun) throw failure('BUSY');
  frozen = true;
  freezeJob = stopWriters();
  await freezeJob;
  if (args.manual) {
    const info = await details(args.limit);
    if (
      info.bytes > args.limit ||
      (info.warnings.length && !args.confirmWarnings)
    ) {
      frozen = false;
      emit({ type: 'cli.interrupted' });
      throw failure(info.bytes > args.limit ? 'OVERSIZE' : 'README');
    }
  }
  sync();
}
function acceptFiles(message) {
  const { requestId, type, data } = message;
  if (requests.has(requestId)) {
    if (requests.get(requestId) !== type + '\n' + data.path)
      throw failure('REQUEST_CONFLICT');
    emit({ type: 'file.saved', requestId, path: data.path });
    return;
  }
  const work = writes.then(async () => {
    const path = data.path;
    const hash =
      type === 'file.write'
        ? await edit(path, data.text)
        : await remove(path).then(() => 'deleted');
    requests.set(requestId, type + '\n' + path);
    broadcast({ direct: { path, hash } });
    record({
      type: 'web.' + type,
      source: 'web',
      actor: 'USER',
      content: { path, requestId },
    });
    emit({ type: 'file.saved', requestId, path });
    emit({ type: 'file.list', ...(await list(limit)) });
  });
  writes = work.catch(() => undefined);
  return work;
}
async function input(message) {
  const { type, data, requestId } = message;
  if (frozen || paused || (started && Date.now() >= deadlineAt))
    throw failure('STATE');
  if (!started) throw failure('STATE');
  switch (type) {
    case 'chat.send':
      return agent.prompt(requestId, data.text, previous);
    case 'chat.cancel':
      return agent.cancel(requestId);
    case 'terminal.open':
      return terminals.open('bash');
    case 'terminal.close':
      return terminals.close('bash');
    case 'terminal.input':
    case 'terminal.resize':
      return terminals.input(data);
    case 'file.list':
      emit({ type, ...(await list(limit)) });
      break;
    case 'file.read':
      emit({
        type: 'file.content',
        requestId,
        path: data.path,
        text: await readText(data.path),
      });
      record({
        type,
        source: 'web',
        actor: 'USER',
        content: { path: data.path },
      });
      break;
    case 'file.write':
    case 'file.delete':
      return acceptFiles(message);
    case 'staff.send':
      staff.push({ role: 'me', text: data.text });
      emit({ type: 'staff.message', role: 'me', text: data.text });
      record({
        type,
        source: 'web',
        actor: 'USER',
        content: { text: data.text },
      });
      staff.push({ role: 'staff', text: data.reply });
      emit({ type: 'staff.message', role: 'staff', text: data.reply });
      record({
        type: 'staff.message',
        source: 'web',
        actor: 'UNKNOWN',
        content: { text: data.reply },
      });
      break;
    case 'web.action':
      record({ type, source: 'web', actor: 'USER', content: data });
      break;
    default:
      throw failure('INPUT');
  }
}
async function handle({ method, data }) {
  switch (method) {
    case 'ide.result': {
      const work = writes.then(() => agent.receive(data));
      writes = work.catch(() => undefined);
      return work;
    }
    case 'attach':
      if (data.model && !agent.models.includes(data.model))
        agent.models.push(data.model);
      if (!previous.length && data.history?.length) {
        for (const line of data.history) {
          if (line.requestId) agent.seen.add(line.requestId);
          if (
            !line.requestId ||
            !agent.history.some((item) => item.requestId === line.requestId)
          )
            previous.push(line);
        }
      }
      sync();
      break;
    case 'check': {
      await access(root, constants.R_OK | constants.W_OK);
      const summary = started
        ? await details(data.limit)
        : { bytes: 0, warnings: [] };
      return {
        ...summary,
        loginReady: true,
        models: agent.models,
        busy: !!agent.active,
      };
    }
    case 'select':
      await agent.select(data.model);
      break;
    case 'start':
      if (agent.fixed !== data.model) throw failure('LOGIN_REQUIRED');

      started = true;
      limit = data.limit;
      deadlineAt = Date.parse(data.deadlineAt);
      if (!Number.isFinite(deadlineAt)) throw failure('STATE');
      sync();
      emit({ type: 'file.list', ...(await list(limit)) });
      break;
    case 'pause':
      paused = true;
      if (agent.active) agent.cancel(agent.active.id);
      await writes;
      await signalChildren('SIGSTOP');
      sync();
      break;
    case 'resume':
      if (!data.preparation) {
        deadlineAt = Date.parse(data.deadlineAt);
        if (!Number.isFinite(deadlineAt)) throw failure('STATE');
      }
      await signalChildren('SIGCONT');
      paused = false;
      frozen = false;
      sync();
      break;
    case 'input':
      return input(data);
    case 'freeze':
      return freeze(data);
    case 'logout':
      await stopWriters();
      return;
    default:
      throw failure('UNKNOWN');
  }
}
let freezeJob;
const broadcast = await listen(runnerSocket, handle);
ready = true;
setInterval(() => {
  if (ready && started && !paused && !frozen && Date.now() >= deadlineAt) {
    void freeze({ manual: false }).catch(() =>
      emit({ type: 'error', code: 'STATE', retryable: false }),
    );
  }
}, 250);
