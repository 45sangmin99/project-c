import { createHash, randomUUID } from 'node:crypto';
import { access, readFile, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { account, Antigravity, cli } from './antigravity.mjs';
import { NativeCli, nativePrograms, nativeProviders } from './native-cli.mjs';
import { Raon } from './raon.mjs';
import { hasPi, installPi, Pi, piProgram, piSettings } from './pi.mjs';
import { modelPort } from './model-proxy.mjs';
import { listenForHooks } from './hook-server.mjs';
import { clean } from './privacy.mjs';
import {
  beforeHash,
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
const profile=process.env.WORKSPACE_PROVIDER??'raon';
const piOptions = piSettings(process.env.WORKSPACE_PI);
const available = ['raon', 'antigravity', ...(await nativeProviders()), ...(piOptions && (await hasPi()) ? ['pi'] : [])];
if (profile !== 'choice' && !available.includes(profile)) throw failure('MODEL');
const installed = profile === 'choice' && available.includes('pi')
  // Pi 시범 이미지에는 Antigravity 실행 파일이 없을 수 있다.
  && !(await access(cli.executable, constants.X_OK).then(() => true, () => false))
  ? available.filter((name) => name !== 'antigravity') : available;
const providers = profile === 'choice' ? installed : [profile];
if (providers.includes('antigravity')) await access(cli.executable, constants.X_OK);
let provider=profile==='choice'?null:profile;
let hookDetails=false;
const hookTurns=new Map();
// 우리 서버를 거치는 AI는 응시자가 로그인하지 않는다.
const managed = () => provider === 'raon' || provider === 'pi';
let loggedIn = managed(),
  started = false,
  paused = false,
  frozen = false,
  deadlineAt = 0,
  limit = 0,
  ready = false;
let writes = Promise.resolve();
const previous = [];
const emit = (payload) => broadcast({ browser: payload });
const record = (event) =>
  broadcast({ event: { ...event, content: clean(event.content), timestamp: new Date().toISOString() } });
const raon=new Raon(emit, record, (raon) => broadcast({ raon }), {
  list: async () => (await list(limit)).files,
  read: readText,
  // ide.result 전체가 쓰기 대기열에서 실행된다. 여기서 다시 대기하면 자기 자신을 기다린다.
  edit: async (path, text, expected) => {
    const beforeSha256=await beforeHash(path);
    if(beforeSha256 !== expected || frozen || paused) throw failure('CONFLICT');
    const afterSha256 = await edit(path, text);
    return {beforeSha256,afterSha256};
  },
  direct: direct => broadcast({direct}),
  running: () => started && !paused && !frozen && Date.now() < deadlineAt,
});
const personal=new Antigravity(emit,record);
if (available.includes('pi')) {
  await installPi(piProgram.settings, {
    baseUrl: `http://127.0.0.1:${modelPort}/v1`, api: piOptions.api, models: piOptions.models,
  });
}
const pi = available.includes('pi')
  ? new Pi(emit, record, { direct: (direct) => broadcast({ direct }) }, {
      models: piOptions.models.map(({ id }) => id), approval: piOptions.approval,
    })
  : null;
function agentFor(name) {
  if (name === 'raon') return raon;
  if (name === 'pi') return pi;
  if (!name || name === 'antigravity') return personal;
  return new NativeCli(nativePrograms[name]);
}
let agent = agentFor(provider);
const program = () => agent instanceof NativeCli ? agent.program : cli;
const terminals = new Terminals(emit, record, verify);
let pausedSince;
const requests = new Map();
const staff = [];

function sync() {
  emit({
    type: 'session.state',
    pausedSince,
    state: frozen
      ? 'FROZEN'
      : paused
        ? 'PAUSED'
        : started
          ? 'RUNNING'
          : 'READY',
    provider,
    providers,
    loginReady: loggedIn,
    history: previous,
    staff,
    ...agent.sync(),
    ...terminals.state(),
  });
}
async function verify() {
  if (!provider || managed()) return loggedIn;
  loggedIn = await account(program().status, program().executable);
  if (loggedIn && agent === personal) {
    try {
      await agent.open();
    } catch (e) {
      loggedIn = false;
      throw e;
    }
  }
  sync();
  return loggedIn;
}
async function login(method) {
  if (method && (provider !== 'claude' || !['console', 'sso'].includes(method))) throw failure('INPUT');
  if (!(await verify())) {
    if (terminals.handles.has('login')) {
      terminals.close('login');
      await delay(150);
    }
    const target = program();
    if (!frozen && !paused && (!started || agent === personal))
      terminals.open('login', method ? { ...target, login: [...target.login, '--' + method] } : target);
  }
}
async function logout() {
  loggedIn = false;
  terminals.close('login');
  terminals.close('agent');
  if (agent === personal) agent.close();
  await account(program().logout, program().executable);
  sync();
}
async function signalChildren(signal) {
  // 두 작업 계정에 속한 프로세스만 제어한다.
  const processes = (await readdir('/proc')).filter((pid) => /^\d+$/.test(pid));
  await Promise.all(
    processes.map(async (pid) => {
      const status = await readFile('/proc/' + pid + '/status', 'utf8').catch(
        () => '',
      );
      const uid = Number(status.match(/^Uid:\s+(\d+)/m)?.[1]);
      if (uid !== cli.uid && uid !== shellUid) return;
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
  terminals.close('agent');
  terminals.close('login');
  if(agent===personal)agent.close(false);
  if(agent===pi)pi?.close();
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
  if (args.manual && (agent.active || terminals.agentBusy) && !args.stopActiveRun) throw failure('BUSY');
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
function serialize(fn) {
  const work = writes.then(fn);
  writes=work.catch(()=>undefined);
  return work;
}
function acceptFiles({ requestId, type, data }) {
  return serialize(async () => {
    const {path}=data;
    const key=createHash('sha256').update(JSON.stringify([type,path,data.text])).digest('hex');
    if (requests.has(requestId)) {
      if(requests.get(requestId)!==key) throw failure('REQUEST_CONFLICT');
      emit({type:'file.saved', requestId, path});
      return;
    }
    const beforeSha256=await beforeHash(path);
    const afterSha256=type==='file.write' ? await edit(path,data.text) : await remove(path).then(()=>null);
    requests.set(requestId,key);
    const saveId=randomUUID();
    const link='save/'+saveId;
    record({
      type:'web.'+type,source:'web',actor:'USER',saveId,link,
      content:{path,requestId,beforeSha256,afterSha256},
    });
    broadcast({direct:{path,beforeSha256,afterSha256,actor:'USER',saveId,parent:link}});
    emit({type:'file.saved',requestId,path});
    emit({type:'file.list',...(await list(limit))});
  });
}
async function input(message) {
  const { type, data, requestId } = message;
  if (frozen || paused || (started && Date.now() >= deadlineAt))
    throw failure('STATE');
  if(type==='login.choose'){
    if (provider || started || !providers.includes(data.provider)) throw failure('MODEL');
    provider=data.provider;
    loggedIn=managed();
    agent = agentFor(provider);
    return sync();
  }
  if ((type.startsWith('login.') || data?.terminal === 'login') && (!provider || managed()))
    throw failure('INPUT');
  if (started && agent instanceof NativeCli && type.startsWith('login.')) throw failure('STATE');
  if (type === 'login.open') return login(data?.method);
  if (type === 'login.logout') return logout();
  if (
    data?.terminal === 'login' &&
    ['terminal.input', 'terminal.resize'].includes(type)
  )
    return terminals.input(data);
  if (!started) throw failure('STATE');
  if (type === 'agent.open' || type === 'agent.close' || data?.terminal === 'agent') {
    if (!(agent instanceof NativeCli) || !loggedIn || !agent.fixed) throw failure('STATE');
    if (type === 'agent.open') return terminals.open('agent', agent.program);
    if (type === 'agent.close') return terminals.close('agent');
    if (type !== 'terminal.input' && type !== 'terminal.resize') throw failure('INPUT');
    return terminals.input(data);
  }
  if (agent instanceof NativeCli && type.startsWith('chat.')) {
    if (!loggedIn || !agent.fixed) throw failure('STATE');
    if (type !== 'chat.send') throw failure('INPUT');
    return agent.prompt(requestId, data.text, terminals);
  }
  switch (type) {
    case 'chat.send':
      if (!loggedIn) throw failure('LOGIN_REQUIRED');
      return agent.prompt(requestId, data.text, previous,data.retryOf);
    case 'chat.cancel':
      return agent.cancel(requestId);
    case 'tool.decision':
      if(agent!==personal&&(!pi||agent!==pi))throw failure('INPUT');
      return agent.decide(data.callId, data.allow);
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
        actor: data.automatic === true ? 'UNKNOWN' : 'USER',
        content: { path: data.path, automatic: data.automatic === true },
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
      if(agent!==raon)throw failure('INPUT');
      return serialize(() => raon.receive(data));
    }
    case 'attach':
      if (!previous.length && data.history?.length) {
        for (const line of data.history) {
          if (line.requestId) agent.seen?.add(line.requestId);
          if (
            !line.requestId ||
            !agent.history?.some((item) => item.requestId === line.requestId)
          )
            previous.push({ ...line, text: clean(line.text) });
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
        provider:provider??undefined,
        loginReady: loggedIn,
        models: agent.models,
        busy: !!agent.active || terminals.agentBusy,
      };
    }
    case 'select':
      if (!(await verify())) throw failure('LOGIN_REQUIRED');
      await agent.select(data.model);
      break;
    case 'start':
      if (!loggedIn || agent.fixed !== data.model)
        throw failure('LOGIN_REQUIRED');
      if(agent===personal)agent.newTask = data.restore;
      hookDetails=data.hookDetails===true;
      started = true;
      limit = data.limit;
      deadlineAt = Date.parse(data.deadlineAt);
      if (!Number.isFinite(deadlineAt)) throw failure('STATE');
      sync();
      emit({ type: 'file.list', ...(await list(limit)) });
      break;
    case 'pause':
      pausedSince??=Date.now();
      paused = true;
      if(agent===raon&&agent.active)agent.cancel(agent.active.id);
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
      pausedSince=undefined;
      frozen = false;
      sync();
      break;
    case 'input':
      return input(data);
    case 'freeze':
      return freeze(data);
    case 'logout':
      await stopWriters();
      if (provider && !managed()) return logout();
      return;
    default:
      throw failure('UNKNOWN');
  }
}
let freezeJob;
const broadcast = await listen(runnerSocket, handle);
function hookReady() {
  return started && !paused && !frozen && loggedIn && Date.now() < deadlineAt &&
    !terminals.handles.has('login') && (agent === personal || terminals.handles.has('agent'));
}
if (profile !== 'raon') await listenForHooks((event, source, scope) => {
  if (provider === source && hookReady()) {
    if (agent instanceof NativeCli) {
      if (event.type === 'prompt.submit') terminals.agentBusy = true;
      if (event.type === 'agent.stop') terminals.agentBusy = false;
    }
    if(hookDetails && agent instanceof NativeCli && scope) {
      if(event.type==='prompt.submit') {
        if(hookTurns.size>=128) hookTurns.delete(hookTurns.keys().next().value);
        hookTurns.set(scope,randomUUID());
      }
      const turnId=hookTurns.get(scope);
      if(turnId) {
        event.turnId=turnId;
        if(event.type==='prompt.submit') event.link='prompt/'+turnId;
        if(event.type==='agent.stop'||event.type==='tool.call') event.parent='prompt/'+turnId;
      }
      if(event.type==='agent.stop') hookTurns.delete(scope);
    }
    if(hookDetails && agent===personal && agent.active) event.turnId=agent.active.id;
    record(event);
    if(event.type==='tool.result') broadcast({direct:{scanOnly:true}});
  }
}, cli.uid, undefined, () => hookDetails && hookReady() ? provider : null);
ready = true;
setInterval(() => {
  if (ready && started && !paused && !frozen && Date.now() >= deadlineAt) {
    void freeze({ manual: false }).catch(() =>
      emit({ type: 'error', code: 'STATE', retryable: false }),
    );
  }
}, 250);
