import { createHash, randomUUID } from 'node:crypto';
import { access, readFile, readdir } from 'node:fs/promises';
import { constants, existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { account, Antigravity, cli, environment } from './antigravity.mjs';
import { NativeCli, nativePrograms, nativeProviders } from './native-cli.mjs';
import { Raon } from './raon.mjs';
import { hasPi, installPi, piProgram, piSettings } from './pi.mjs';
import { PiSessions } from './pi-sessions.mjs';
import { modelPort } from './model-proxy.mjs';
import { listPorts, readPage, startCommand } from './preview.mjs';
import { mainTree, Repository } from './git.mjs';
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
  replace,
  root,
} from './files.mjs';
import { failure, listen, runnerSocket } from './local-link.mjs';
import { deadlineFor } from './deadline.mjs';
import { Shells } from './shells.mjs';
import { gitEnvironment, Terminals, shellUid } from './terminal.mjs';

process.umask(0o002);
await initRoot();
const profile=process.env.WORKSPACE_PROVIDER??'raon';
const trial = process.env.WORKSPACE_TRIAL === 'true';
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
const repository = new Repository({
  directory: root, trees: '/worktrees', uid: shellUid, gid: 12000,
  env: { ...environment('candidate', '/home/candidate'), ...gitEnvironment }, onChange: trackMain,
});
const directoryOf = (tree = mainTree) => repository.path(tree);
let gitState = null;
if (available.includes('pi')) {
  await installPi(piProgram.settings, {
    baseUrl: `http://127.0.0.1:${modelPort}/v1`, api: piOptions.api, models: piOptions.models,
  });
}
const pi = available.includes('pi')
  ? new PiSessions(emit, record, { direct: (direct) => broadcast({ direct }), restore: restoreFile }, {
      models: piOptions.models.map(({ id }) => id), approval: piOptions.approval, pathOf: directoryOf,
      branchOf: (tree) => gitState?.trees.find((item) => item.id === tree)?.branch ?? null,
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
const shells = new Shells(emit, record, terminals.runs);
let pausedSince;
const requests = new Map();
const staff = [];
const notesPath = '.sphinx/notes.json';
/** 확인한 내용. 새 컨테이너에서도 저장본에서 되살린다. */
let notes = null;
// 웹은 여기에 없는 기능을 숨긴다. 예전 이미지는 목록을 보내지 않는다.
const commonFeatures = ['terminal.running', 'shells', 'staff', 'notes', 'preview'];
/** 응시자나 AI가 켠 서버의 포트 */
let ports = [];
async function findPorts() {
  const found = await listPorts([cli.uid, shellUid]);
  if (String(found) !== String(ports)) {
    ports = found;
    emit({ type: 'preview.ports', ports });
  }
  return ports;
}
setInterval(() => {
  if (started && !paused && !frozen) void findPorts().catch(() => undefined);
}, 1500).unref();
/** 요청 번호가 있는 물음에 답한다. 실패해도 다른 입력을 막지 않는다. */
function answerPreview(requestId, work) {
  void work().then(
    (data) => emit({ type: 'preview.result', requestId, ok: true, data }),
    (error) => emit({ type: 'preview.result', requestId, ok: false, code: error.code ?? 'FAILED' }),
  );
}
const piFeatures = ['steps', 'queue', 'approval', 'undo', 'fork', 'sessions'];
const features = () => [
  ...commonFeatures,
  ...(repository.ready ? ['git'] : []),
  ...(pi && agent === pi ? piFeatures : []),
  ...(pi && agent === pi && piOptions.models.some(({ input }) => input?.includes('image')) ? ['images'] : []),
];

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
    features: features(),
    shells: shells.state(),
    loginReady: loggedIn,
    history: previous,
    staff,
    notes,
    ports,
    git: gitState,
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
      if (agent === pi) agent.cancelAll();
      else agent.cancel(agent.active.id);
    } catch {
      /* 이미 끊어진 작업은 재실행하지 않는다. */
    }
    for (let i = 0; i < 15 && agent.active; i++) await delay(100);
  }
  terminals.close('bash');
  terminals.close('agent');
  terminals.close('login');
  shells.closeAll();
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
    // 시간이 끝나 스스로 멈춘 뒤에 제출하라는 말이 온다.
    await finalize(args);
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
  await finalize(args);
  sync();
}
let isFinal = false;
/** 제출이면 main의 파일로 맞추고, 잠시 나가는 것이면 모든 브랜치를 묶어 둔다. */
async function finalize({ manual, submit }) {
  if (isFinal || !repository.ready) return;
  if (manual || submit) {
    await repository.finalize().catch(() => record({ type: 'git.failed', source: 'web', actor: 'UNKNOWN', content: {} }));
    isFinal = true;
  } else if (trial) {
    // 회수 후에는 이 묶음만으로 다른 워크트리까지 복원해야 한다.
    await repository.save();
  } else await repository.save().catch(() => undefined);
}
function serialize(fn) {
  const work = writes.then(fn);
  writes=work.catch(()=>undefined);
  return work;
}
/** AI가 고친 파일을 앞 내용으로 돌린다. 그 뒤에 달라졌으면 건드리지 않는다. */
function restoreFile(path, before, after, tree = mainTree) {
  const base = directoryOf(tree);
  return serialize(async () => {
    const now = await readText(path, base).catch((error) => (error.code === 'ENOENT' ? null : undefined));
    if (now !== after) return false;
    const digest = (text) => (text === null ? null : createHash('sha256').update(text).digest('hex'));
    if (before === null) await remove(path, base);
    else await replace(path, (handle) => handle.writeFile(before), base);
    const saveId = randomUUID();
    const link = 'save/' + saveId;
    const change = { path, beforeSha256: digest(after), afterSha256: digest(before) };
    record({
      type: before === null ? 'web.file.delete' : 'web.file.write',
      source: 'web', actor: 'USER', saveId, link, content: { ...change, ...inTree(tree) },
    });
    if (tree === mainTree) broadcast({ direct: { ...change, actor: 'USER', saveId, parent: link } });
    void refreshGit();
    return true;
  });
}
const inTree = (tree) => (tree && tree !== mainTree ? { tree } : {});
async function emitFiles(tree) {
  const { files } = await list(limit, directoryOf(tree));
  emit({ type: 'tree.files', tree, files });
}

/** 제출하는 폴더의 파일을 Git이 바꿀 때, 응시자가 한 일로 기록에 잇는다. */
async function trackMain(paths, run) {
  // 많으면 하나씩 잇는 데 오래 걸린다. 이때는 주체 미상으로 남고, 커밋 기록으로 알 수 있다.
  const tracked = paths.length <= 40 ? paths : [];
  const before = await Promise.all(tracked.map((path) => beforeHash(path).catch(() => undefined)));
  const result = await run();
  const parent = 'git/' + randomUUID();
  for (const [index, path] of tracked.entries()) {
    const beforeSha256 = before[index];
    const afterSha256 = await beforeHash(path).catch(() => undefined);
    if (beforeSha256 !== undefined && afterSha256 !== undefined && beforeSha256 !== afterSha256)
      broadcast({ direct: { path, beforeSha256, afterSha256, actor: 'USER', saveId: randomUUID(), parent } });
  }
  return result;
}

let refreshing = null, isStale = false;
/** 워크트리와 커밋이 달라졌을 때만 화면에 알린다. 겹쳐 부르면 한 번만 더 읽는다. */
function refreshGit() {
  if (!repository.ready || frozen) return Promise.resolve();
  if (refreshing) { isStale = true; return refreshing; }
  refreshing = repository.state().then((next) => {
    if (JSON.stringify(next) === JSON.stringify(gitState)) return;
    gitState = next;
    emit({ type: 'git.state', ...next });
  }).catch(() => undefined).finally(() => {
    refreshing = null;
    if (isStale) { isStale = false; void refreshGit(); }
  });
  return refreshing;
}
async function watchGit() {
  let saved = Date.now();
  for (;;) {
    const from = Date.now();
    if (started && !paused && !frozen && repository.ready) {
      await refreshGit();
      if (Date.now() - saved > 20_000) {
        saved = Date.now();
        await repository.save().catch(() => undefined);
      }
    }
    // 느린 환경에서는 살피는 데 쓰는 시간이 전체의 4분의 1을 넘지 않게 한다.
    await delay(Math.max(2500, (Date.now() - from) * 3));
  }
}

const gitActions = {
  'git.diff': (data) => repository.diff(data),
  'git.show': async ({ commit }) => ({ files: await repository.show(commit) }),
  'git.plan': ({ branch }) => repository.mergePlan(branch),
  'git.commit': (data) => repository.commit(data),
  'git.tree': (data) => repository.createTree(data),
  'git.branch': (data) => repository.createBranch(data),
  'git.switch': async (data) => {
    if (pi?.isBusyIn(data.tree) || (data.tree === mainTree && agent !== pi && agent.active)) throw failure('BUSY');
    return repository.switchBranch(data);
  },
  'git.merge': (data) => repository.merge(data),
};
async function runGitRequest(type, data, requestId) {
  try {
    if (!repository.ready) throw failure('GIT');
    const result = await gitActions[type](data);
    const isDone = !result.clash?.length && !result.dirty?.length;
    if (isDone && !['git.diff', 'git.show', 'git.plan'].includes(type)) {
      const { branch, commit, files, added, removed, conflicts } = result;
      record({
        type, source: 'web', actor: 'USER',
        content: {
          branch, commit, files, added, removed, conflicts, ...inTree(data.tree ?? (type === 'git.tree' ? result.id : undefined)),
          ...(type === 'git.commit' ? { text: data.message } : {}),
        },
      });
      await refreshGit();
      void repository.save().catch(() => undefined);
    }
    emit({ type: 'git.result', requestId, ok: true, data: result });
  } catch (error) {
    emit({ type: 'git.result', requestId, ok: false, code: /^[A-Z_]{2,40}$/.test(error.code ?? '') ? error.code : 'GIT' });
  }
}
function acceptFiles({ requestId, type, data }) {
  return serialize(async () => {
    const {path, tree=mainTree}=data;
    const base=directoryOf(tree);
    const key=createHash('sha256').update(JSON.stringify([type,path,data.text,tree])).digest('hex');
    if (requests.has(requestId)) {
      if(requests.get(requestId)!==key) throw failure('REQUEST_CONFLICT');
      emit({type:'file.saved', requestId, path});
      return;
    }
    const beforeSha256=await beforeHash(path,base);
    const afterSha256=type==='file.write' ? await edit(path,data.text,base) : await remove(path,base).then(()=>null);
    requests.set(requestId,key);
    const saveId=randomUUID();
    const link='save/'+saveId;
    record({
      type:'web.'+type,source:'web',actor:'USER',saveId,link,
      content:{path,requestId,beforeSha256,afterSha256,...inTree(tree)},
    });
    emit({type:'file.saved',requestId,path});
    void refreshGit();
    if(tree!==mainTree) return emitFiles(tree);
    broadcast({direct:{path,beforeSha256,afterSha256,actor:'USER',saveId,parent:link}});
    emit({type:'file.list',...(await list(limit))});
  });
}
function onlyPi() {
  if (!pi || agent !== pi) throw failure('INPUT');
  return pi;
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
      if (agent !== pi) return agent.prompt(requestId, data.text, previous, data.retryOf);
      return agent.prompt(requestId, data.text, previous, data.retryOf, {
        session: data.session, when: data.when, images: data.images,
      });
    case 'chat.cancel':
      return agent.cancel(requestId);
    case 'tool.decision':
      if(agent!==personal&&(!pi||agent!==pi))throw failure('INPUT');
      return agent.decide(data.callId, data.allow, !trial && data.always);
    case 'chat.queue':
      return onlyPi().queued(data);
    case 'session.create':
      return onlyPi().create(data);
    case 'session.update':
      if (trial && data.approval === 'auto') throw failure('INPUT');
      return onlyPi().update(data);
    case 'session.remove':
      return onlyPi().remove(data.session);
    case 'session.undo':
      return onlyPi().undo(data);
    case 'step.read':
      emit({ type: 'step.detail', requestId, callId: data.callId, detail: onlyPi().detail(data) });
      return;
    case 'shell.open':
      return shells.open(data.id, data.tree, directoryOf(data.tree));
    case 'git.diff':
    case 'git.show':
    case 'git.plan':
    case 'git.commit':
    case 'git.tree':
    case 'git.branch':
    case 'git.switch':
    case 'git.merge':
      // 기다리는 동안 다른 입력을 막지 않는다.
      void runGitRequest(type, data, requestId);
      return;
    case 'shell.close':
      return shells.close(data.id);
    case 'shell.input':
    case 'shell.resize':
      return shells.input(data);
    case 'terminal.open':
      return terminals.open('bash');
    case 'terminal.close':
      return terminals.close('bash');
    case 'terminal.input':
    case 'terminal.resize':
      return terminals.input(data);
    case 'file.list':
      if (data?.tree && data.tree !== mainTree) await emitFiles(data.tree);
      else emit({ type, ...(await list(limit)) });
      break;
    case 'file.read':
      emit({
        type: 'file.content',
        requestId,
        path: data.path,
        text: await readText(data.path, directoryOf(data.tree)),
      });
      record({
        type,
        source: 'web',
        actor: data.automatic === true ? 'UNKNOWN' : 'USER',
        content: { path: data.path, automatic: data.automatic === true, ...inTree(data.tree) },
      });
      break;
    case 'file.write':
    case 'file.delete':
      return acceptFiles(message);
    case 'staff.send':
      for (const [role, text, actor, name] of [['me', data.text, 'USER', type], ['staff', data.reply, 'UNKNOWN', 'staff.message']]) {
        const line = {
          role, text, at: Date.now(), ...(data.person ? { person: data.person } : {}),
          ...(role === 'me' && data.quote ? { quote: data.quote } : {}),
        };
        staff.push(line);
        emit({ type: 'staff.message', ...line });
        record({ type: name, source: 'web', actor, content: { text, person: data.person, quote: line.quote } });
      }
      break;
    case 'notes.save':
      notes = data.items;
      // 저장본과 제출본에 함께 들어간다. 화면의 파일 목록에는 보이지 않는다.
      await serialize(() => replace(notesPath, (handle) => handle.writeFile(JSON.stringify(notes))));
      break;
    case 'preview.fetch':
      answerPreview(requestId, async () => {
        if (!(await findPorts()).includes(data.port)) throw failure('PORT');
        return readPage(data.port, data.path);
      });
      break;
    case 'preview.command':
      answerPreview(requestId, async () => ({ command: await startCommand(directoryOf(data.tree)) }));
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
      pi?.restore(data.sessions?.map((session) => ({
        ...session, lines: session.lines.map((line) => ({ ...line, text: clean(line.text) })),
      })));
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
        supportsTrial: trial && provider === 'pi' && piOptions?.approval === 'ask',
        ...(agent === pi ? pi.activity() : {}),
      };
    }
    case 'select':
      if (!(await verify())) throw failure('LOGIN_REQUIRED');
      await agent.select(data.model);
      break;
    case 'start': {
      if (!loggedIn || agent.fixed !== data.model)
        throw failure('LOGIN_REQUIRED');
      const nextDeadline = deadlineFor(data);
      if (trial && (provider !== 'pi' || piOptions?.approval !== 'ask')) throw failure('MODEL');
      if(agent===personal)agent.newTask = data.restore;
      // 첫 요청을 기다리지 않게 미리 켜고, 고를 수 있는 추론 강도도 이때 안다.
      if(agent===pi)pi?.open();
      hookDetails=data.hookDetails===true;
      if (trial) await repository.open();
      else if (existsSync('/usr/bin/git')) await repository.open().catch(() => undefined);
      notes = await readText(notesPath).then(JSON.parse, () => null);
      started = true;
      limit = data.limit;
      deadlineAt = nextDeadline;
      sync();
      emit({ type: 'file.list', ...(await list(limit)) });
      break;
    }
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
        deadlineAt = deadlineFor(data);
      }
      await signalChildren('SIGCONT');
      if (trial) isFinal = false;
      paused = false;
      pausedSince=undefined;
      frozen = false;
      sync();
      break;
    case 'input':
      return input(data);
    case 'freeze':
      return freeze(data);
    case 'ports':
      return { ports: started && !paused && !frozen ? await findPorts() : [] };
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
void watchGit();
setInterval(() => {
  if (ready && started && !paused && !frozen && Date.now() >= deadlineAt) {
    void freeze({ manual: false }).catch(() =>
      emit({ type: 'error', code: 'STATE', retryable: false }),
    );
  }
}, 250);
