// Pi를 RPC로 실행하고 나온 일을 화면과 응시 기록으로 옮긴다. 화면 쪽 모양은 Raon, Antigravity와 같다.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import { access, chmod, mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { cli, environment } from './antigravity.mjs';
import { root } from './files.mjs';
import { countLines } from './line-diff.mjs';
import { failure } from './local-link.mjs';
import { channel, keyVariable } from './pi-channel.mjs';
import { redactText } from './privacy.mjs';
import { summarize } from './test-evidence.mjs';

const provider = 'gateway';
const extension = new URL('./pi-extension.mjs', import.meta.url).pathname;
const toolNames = {
  read: 'read_file', write: 'write_file', edit: 'edit_file', bash: 'run_command',
  grep: 'grep_search', find: 'find_by_name', ls: 'list_dir', subagent: 'task_boundary',
};
// Pi의 기본 안내는 영어라서 짧은 한국어 요청에 영어로 답할 때가 있다.
const instruction = 'Always reply in the language of the latest user message.';
// 도구가 나란히 끝나면 순서가 섞이므로 경로순으로 보인다.
const filesOf = (turn) => [...turn.files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
const maxDetails = 300;
const maxDetail = 60_000;
const maxQueue = 20;
const rpcTimeout = 15_000;
const answerReasons = { stop: 'end_turn', length: 'max_tokens', error: 'provider', aborted: 'cancelled' };

export const piProgram = {
  executable: '/usr/local/bin/node',
  script: '/opt/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js',
  settings: '/opt/pi/agent',
  sessions: '/home/agent/.sphinx-pi',
  uid: cli.uid,
  gid: cli.gid,
  env: {
    ...environment('agent', cli.home), GIT_CONFIG_SYSTEM: new URL('./gitconfig', import.meta.url).pathname,
    // 깃트리에서 AI가 한 커밋을 알아볼 수 있게 한다.
    GIT_AUTHOR_NAME: 'AI', GIT_AUTHOR_EMAIL: 'ai@workspace.local',
    GIT_COMMITTER_NAME: 'AI', GIT_COMMITTER_EMAIL: 'ai@workspace.local',
  },
};

const apis = ['openai-completions', 'openai-responses', 'anthropic-messages'];
/** 배포 설정에서 온 Pi 설정을 확인한다. 설정이 없으면 이 이미지는 Pi를 제공하지 않는다. */
export function piSettings(text) {
  if (!text) return null;
  const { api, models, approval = 'ask' } = JSON.parse(text);
  if (!apis.includes(api) || !Array.isArray(models) || !models.length ||
      models.some((model) => typeof model?.id !== 'string') || !['ask', 'auto'].includes(approval))
    throw failure('MODEL');
  return { api, models, approval };
}
export async function hasPi() {
  return access(piProgram.script, constants.R_OK).then(() => true, () => false);
}

/**
 * 모델과 게이트웨이 설정을 쓴다. 키는 파일에 적지 않는다.
 * Pi는 이 폴더에 잠금 파일과 auth.json을 만들어야 요청을 보낸다. 그래서 폴더는 열어 두되
 * sticky 비트를 켜서, Runner의 계정으로 만든 설정은 Pi와 AI가 바꾸거나 지우지 못하게 한다.
 */
export async function installPi(directory, { baseUrl, api, models }) {
  await mkdir(directory, { recursive: true, mode: 0o755 });
  const files = {
    'models.json': {
      providers: { [provider]: { baseUrl, api, apiKey: '$' + keyVariable, models: models.map((model) => ({ ...model })) } },
    },
    'settings.json': { enableInstallTelemetry: false, quietStartup: true },
  };
  for (const [name, value] of Object.entries(files)) {
    await writeFile(join(directory, name), JSON.stringify(value), { mode: 0o444 });
  }
  await chmod(directory, 0o1777);
}

const summarizeTool = (text) => (redactText(text) ?? '[가림]').slice(0, 2048);
// 비밀과 개인정보를 가린 글을 AI에게 보낸다. 화면에도 가린 글을 보여 무엇을 보냈는지 알게 한다.
function safePrompt(text) {
  const safe = redactText(text);
  if (!safe?.trim()) throw failure('SENSITIVE');
  return safe;
}
function restored(previous) {
  const lines = previous
    .filter((line) => ['user', 'agent'].includes(line.role) && typeof line.text === 'string')
    .slice(-8)
    .map((line) => (line.role === 'user' ? '응시자: ' : 'AI: ') + line.text.slice(0, 1800));
  if (!lines.length) return '';
  return '작업 공간을 새로 열었습니다. 지금 폴더의 파일을 기준으로 이어서 작업하세요. 아래는 앞선 대화입니다.\n' +
    lines.join('\n') + '\n\n새 요청: ';
}
const textOf = (message) =>
  (message.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('');
const statusOf = (message) => Number(/^\s*([45]\d\d)\b/.exec(message ?? '')?.[1]) || undefined;

// Pi의 input은 캐시에서 읽은 토큰을 뺀 값이다. 다른 연결과 같은 뜻이 되도록 모두 더한다.
function usageOf(usage) {
  if (!usage?.totalTokens) return undefined;
  return {
    inputTokens: usage.input + usage.cacheRead + usage.cacheWrite,
    outputTokens: usage.output,
    totalTokens: usage.totalTokens,
    cachedReadTokens: usage.cacheRead,
    cachedWriteTokens: usage.cacheWrite,
    ...(Number.isSafeInteger(usage.reasoning) ? { thoughtTokens: usage.reasoning } : {}),
  };
}
function add(total, usage) {
  if (!usage) return total;
  const sum = { ...total };
  for (const [key, value] of Object.entries(usage)) sum[key] = (sum[key] ?? 0) + value;
  return sum;
}

export class Pi {
  models = [];
  history = [];
  seen = new Set();
  progress = [];
  active = null;
  interrupted = false;
  main = randomUUID();
  session = randomUUID();
  decisions = new Map();
  running = new Set();
  /** 응시자가 답을 기다리지 않고 쌓아 둔 요청 */
  queue = [];
  /** 요청마다 한 일. 새로고침한 화면이 앞의 작업도 다시 보여 줄 수 있게 한다. */
  turns = new Map();
  /** 단계를 펼쳤을 때 보여 줄 내용. 많아지면 오래된 것부터 버린다. */
  details = new Map();
  levels = [];
  waiting = new Map();
  touched = Date.now();

  /**
   * workspace.direct는 파일 변경을 바로 확인하라고 Sidecar에 알린다.
   * workspace.restore(경로, 전 내용, 지금 내용)는 되돌리기에 쓴다. 지금 내용이 다르면 고치지 않고 false를 돌려준다.
   */
  constructor(emit, record, workspace, {
    program = piProgram, directory = root, models, key = 'managed', approval = 'ask', thinking, id, fork, tree = 'main',
  }) {
    Object.assign(this, { emit, workspace, program, directory, models, key, approval, thinking, fork, tree });
    // 하위 에이전트가 아닌 기록의 번호다. 세션을 나누면 세션의 번호와 같다.
    if (id) this.main = id;
    this.write = record;
  }

  sync() {
    return {
      models: this.models, model: this.fixed, active: this.active?.id ?? null,
      partial: this.active?.partial ?? '', messages: this.history.slice(-100),
      permissions: [...this.decisions.values()].map(({ callId, summary }) => ({ callId, summary })),
      progress: this.progress, interrupted: this.interrupted,
      turns: [...this.turns.values()].map(({ undo: _undo, ...turn }) => ({ ...turn, files: filesOf(turn) })),
      tree: this.tree, queue: this.queueItems(), approval: this.approval, thinking: this.thinking ?? null, levels: this.levels,
    };
  }

  queueItems() {
    return this.queue.map(({ id, text, images }) => ({ requestId: id, text, images: images?.length ?? 0 }));
  }
  showQueue() {
    this.emit({ type: 'chat.queue', items: this.queueItems() });
  }

  select(model) {
    if (!this.models.includes(model) || (this.fixed && this.fixed !== model)) throw failure('MODEL');
    this.fixed = model;
  }

  open() {
    if (this.child) return;
    if (!this.fixed) throw failure('MODEL');
    const { program, directory } = this;
    const skills = join(directory, '.agents/skills');
    const prompts = join(directory, '.pi/prompts');
    // -ne와 -na가 작업 폴더의 확장과 설정을 막는다. 글로 된 스킬과 템플릿만 따로 지정해 허용한다.
    const child = spawn(program.executable, [
      program.script, '--mode', 'rpc', '--offline',
      '--no-extensions', '--no-approve', '--no-mcp', '--no-themes', '--no-skills', '--no-prompt-templates',
      '--extension', extension,
      ...(existsSync(skills) ? ['--skill', skills] : []),
      ...(existsSync(prompts) ? ['--prompt-template', prompts] : []),
      '--append-system-prompt', instruction,
      '--session-dir', program.sessions,
      // 처음 켤 때만 원래 대화를 베낀다. 그 뒤로는 이 세션의 번호로 이어 연다.
      ...(this.fork ? ['--fork', this.fork] : []), '--session-id', this.session,
      ...(this.thinking ? ['--thinking', this.thinking] : []),
      '--provider', provider, '--model', this.fixed,
    ], {
      cwd: directory, uid: program.uid, gid: program.gid, detached: true,
      env: {
        ...program.env, PI_CODING_AGENT_DIR: program.settings,
        [keyVariable]: this.key, SPHINX_APPROVAL: this.approval,
      },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.child = child;
    this.fork = undefined;
    this.agents = new Map([['main', { id: this.main, attempt: 1, tools: new Map() }]]);
    child.stdin.on('error', () => undefined);
    const lost = () => {
      if (this.child !== child) return;
      this.child = null;
      this.decisions.clear();
      this.dropRequests();
      if (!this.active) return;
      this.interrupted = true;
      this.emit({ type: 'cli.interrupted' });
      this.finish('interrupted');
    };
    child.once('error', lost);
    child.once('exit', lost);
    // JSON 안에는 U+2028이 그대로 올 수 있다. readline은 거기서도 줄을 나누므로 쓰지 않는다.
    const decoder = new StringDecoder('utf8');
    let rest = '';
    child.stdout.on('data', (chunk) => {
      if (this.child !== child) return;
      const lines = (rest + decoder.write(chunk)).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        let frame;
        try {
          frame = JSON.parse(line);
        } catch {
          continue; // 프로토콜 밖의 출력은 저장하지 않는다.
        }
        this.receive(frame);
      }
    });
    this.applyThinking();
  }

  send(command) {
    if (!this.child?.stdin.writable) throw failure('CLI');
    this.child.stdin.write(JSON.stringify(command) + '\n');
  }

  /** 답이 필요한 명령을 보낸다. Pi가 꺼지면 기다리던 것을 모두 실패로 끝낸다. */
  request(command) {
    const id = 'rpc/' + randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(failure('CLI'));
      }, rpcTimeout);
      this.waiting.set(id, (frame) => {
        clearTimeout(timer);
        this.waiting.delete(id);
        if (frame?.success) resolve(frame.data ?? {});
        else reject(failure('CLI'));
      });
      try {
        this.send({ id, ...command });
      } catch (error) {
        clearTimeout(timer);
        this.waiting.delete(id);
        reject(error);
      }
    });
  }
  dropRequests() {
    for (const finish of [...this.waiting.values()]) finish(null);
  }

  /** 모델이 받는 추론 강도를 묻고, 응시자가 고른 값을 다시 건다. */
  applyThinking() {
    void this.request({ type: 'get_available_thinking_levels' }).then(async ({ levels = [] }) => {
      this.levels = levels.filter((level) => level !== 'off').length ? levels : [];
      if (this.thinking && this.levels.includes(this.thinking))
        await this.request({ type: 'set_thinking_level', level: this.thinking });
      else if (this.levels.length) this.thinking = (await this.request({ type: 'get_state' })).thinkingLevel;
      this.showOptions();
    }).catch(() => undefined);
  }
  showOptions() {
    this.emit({
      type: 'chat.options', approval: this.approval, thinking: this.thinking ?? null, levels: this.levels,
    });
  }
  update({ approval, thinking }) {
    if (approval) {
      this.approval = approval;
      // 묻지 않기로 했으면 지금 기다리는 것도 실행한다.
      if (approval === 'auto') for (const callId of [...this.decisions.keys()]) this.decide(callId, true);
    }
    if (thinking) {
      if (this.levels.length && !this.levels.includes(thinking)) throw failure('INPUT');
      this.thinking = thinking;
      if (this.child) void this.request({ type: 'set_thinking_level', level: thinking }).catch(() => undefined);
    }
    this.showOptions();
  }

  record(agent, event) {
    const turn = this.active;
    this.write({
      source: 'runner', actor: 'AI', agentId: agent.id,
      ...(agent.parentId ? { parentAgentId: agent.parentId } : {}),
      parent: agent.link ?? (turn ? 'prompt/' + turn.id : undefined),
      ...event,
      content: {
        ...(turn ? { requestId: turn.id } : {}),
        // 다른 워크트리에서 한 일은 제출하는 폴더의 파일과 구별한다.
        ...(this.tree === 'main' ? {} : { tree: this.tree }),
        ...event.content,
      },
    });
  }

  prompt(id, input, previous = [], retryOf, { images, when } = {}) {
    if (this.seen.has(id) || this.queue.some((item) => item.id === id))
      return this.emit({ type: 'chat.sync', ...this.sync() });
    if (this.active && when === 'queue') return this.enqueue(id, input, images);
    if (this.active) return this.steer(id, input, images);
    const text = safePrompt(input);
    const retried = this.retry === retryOf &&
      this.history.some((line) => line.role === 'user' && line.requestId === retryOf && line.text === text);
    this.retry = undefined;
    // 새 컨테이너에는 Pi의 대화가 없다. 저장해 둔 대화를 첫 요청에 한 번만 붙인다.
    const context = this.history.length ? '' : restored(previous);
    this.open();
    this.seen.add(id);
    this.interrupted = false;
    this.progress = [];
    const turn = { id, partial: '', text: '', index: 0, started: Date.now(), usage: undefined, reason: 'interrupted' };
    this.active = turn;
    this.touched = Date.now();
    this.turns.set(id, { requestId: id, startedAt: turn.started, steps: [], files: new Map(), undo: new Map(), tree: this.tree, branch: this.branchName ?? null });
    this.accept(id, text, images);
    this.record(this.agents.get('main'), {
      type: 'chat.send', actor: 'USER', link: 'prompt/' + id, parent: undefined,
      content: { requestId: id, text, ...(images?.length ? { images: images.length } : {}), ...(retried ? { retryOf } : {}) },
    });
    this.send({ id: 'prompt/' + id, type: 'prompt', message: context + text, ...this.pictures(images) });
  }
  pictures(images) {
    return images?.length ? { images: images.map(({ mimeType, data }) => ({ type: 'image', mimeType, data })) } : {};
  }
  accept(id, text, images) {
    const count = images?.length ? { images: images.length } : {};
    this.history.push({ requestId: id, role: 'user', text, ...count });
    this.emit({
      type: 'chat.accepted', requestId: id, text, ...count, tree: this.tree, branch: this.branchName ?? null,
    });
  }

  enqueue(id, input, images) {
    if (this.queue.length >= maxQueue) throw failure('BUSY');
    this.queue.push({ id, text: safePrompt(input), images });
    this.showQueue();
  }
  /** 기다리는 요청을 지금 보내거나 뺀다. */
  takeQueued(id, action) {
    const at = this.queue.findIndex((item) => item.id === id);
    if (at < 0) return this.showQueue();
    const [item] = this.queue.splice(at, 1);
    this.showQueue();
    if (action !== 'now') return;
    try {
      this.prompt(item.id, item.text, this.previous, undefined, { images: item.images, when: 'steer' });
    } catch (error) {
      this.queue.splice(at, 0, item);
      this.showQueue();
      throw error;
    }
  }

  /** AI가 일하는 도중에 보낸 말이다. 지금 도구가 끝나면 AI가 읽는다. */
  steer(id, input, images) {
    const turn = this.active;
    if (!turn || turn.cancelled) throw failure('BUSY');
    const text = safePrompt(input);
    this.seen.add(id);
    this.accept(id, text, images);
    this.record(this.agents.get('main'), {
      type: 'chat.send', actor: 'USER',
      content: { requestId: id, text, steer: true, ...(images?.length ? { images: images.length } : {}) },
    });
    this.send({ id: 'steer/' + id, type: 'steer', message: text, ...this.pictures(images) });
    // 허용을 기다리느라 멈춰 있으면 새 말을 읽지 못한다. 그 작업은 거절하고 넘어간다.
    for (const callId of [...this.decisions.keys()]) this.decide(callId, false);
  }

  cancel(id) {
    const turn = this.active;
    if (!turn || turn.id !== id || turn.cancelled) return;
    turn.cancelled = true;
    this.record(this.agents.get('main'), { type: 'chat.cancel', actor: 'USER', content: {} });
    for (const callId of [...this.decisions.keys()]) this.answer(callId, false);
    this.send({ type: 'clear_queue' });
    this.send({ type: 'abort' });
    // 멈추라는 말을 듣지 않으면 프로세스를 끝낸다. 기록은 여기까지의 내용으로 닫는다.
    turn.timer = setTimeout(() => this.active === turn && this.close(), 10000);
  }

  answer(callId, allow) {
    const decision = this.decisions.get(callId);
    if (!decision) return undefined;
    this.decisions.delete(callId);
    this.send({ type: 'extension_ui_response', id: decision.frameId, confirmed: allow });
    this.emit({ type: 'tool.resolved', callId });
    return decision;
  }

  decide(callId, allow, always = false) {
    const decision = this.answer(callId, allow);
    if (!decision) return;
    if (allow && always) this.update({ approval: 'auto' });
    this.record(decision.agent, {
      type: 'tool.decision', actor: 'USER', toolCallId: decision.toolCallId,
      parent: 'tool/' + decision.toolCallId, content: { allow },
    });
  }

  receive(frame) {
    if (frame.type === 'extension_ui_request') return this.receiveExtension(frame);
    if (frame.type === 'response') {
      const finish = this.waiting.get(frame.id);
      if (finish) return finish(frame);
      if (frame.success === false && frame.id === 'prompt/' + this.active?.id) this.finish('interrupted');
      return;
    }
    if (frame.type === 'message_update') {
      const update = frame.assistantMessageEvent;
      const turn = this.active;
      if (turn && update?.type?.endsWith('_delta')) turn.progressAt = Date.now();
      if (update?.type !== 'text_delta' || !turn) return;
      turn.partial += update.delta;
      this.emit({ type: 'chat.delta', requestId: turn.id, index: turn.index++, text: update.delta });
      return;
    }
    if (frame.type === 'agent_settled') {
      this.finish(frame.aborted || this.active?.cancelled ? 'cancelled' : this.active?.reason);
      return;
    }
    this.observe('main', frame);
  }

  receiveExtension(frame) {
    if (frame.method === 'confirm' && frame.title === channel) {
      const { agentId, toolCallId, tool, target } = JSON.parse(frame.message);
      const agent = this.agents.get(agentId);
      if (this.approval === 'auto' && this.active && !this.active.cancelled) {
        this.send({ type: 'extension_ui_response', id: frame.id, confirmed: true });
        return;
      }
      const callId = randomUUID();
      const summary = summarizeTool(`${tool} ${tool === 'bash' ? target : this.pathOf(target)}`);
      this.decisions.set(callId, {
        callId, summary, agent, frameId: frame.id, toolCallId: this.tool(agent, toolCallId).id,
      });
      if (!this.active || this.active.cancelled) {
        this.answer(callId, false);
        return;
      }
      this.emit({ type: 'tool.request', callId, summary });
      return;
    }
    if (frame.method === 'notify' && frame.message.startsWith(channel)) {
      const { agentId, event } = JSON.parse(frame.message.slice(channel.length));
      this.observe(agentId, event);
      return;
    }
    // 우리가 만들지 않은 물음은 기다리지 않게 닫는다.
    if (['select', 'confirm', 'input', 'editor'].includes(frame.method))
      this.send({ type: 'extension_ui_response', id: frame.id, cancelled: true });
  }

  // 공급사가 붙인 도구 번호는 저장하지 않고 우리 번호로 바꾼다.
  tool(agent, raw) {
    if (!agent.tools.has(raw)) agent.tools.set(raw, { id: randomUUID() });
    return agent.tools.get(raw);
  }

  /** 메인과 하위 에이전트의 일을 같은 자리에서 기록한다. */
  observe(name, event) {
    if (event.type === 'agent_opened') return this.openAgent(name, event);
    const agent = this.agents.get(name);
    if (!agent) return;
    if (this.active && ['model_request', 'message_end', 'tool_running', 'tool_execution_end'].includes(event.type)) {
      this.active.progressAt = Date.now();
    }
    switch (event.type) {
      case 'model_request':
        agent.call = event.callId;
        agent.reported = undefined;
        this.record(agent, {
          type: 'model.request', link: 'model/' + event.callId,
          content: { callId: event.callId, model: event.model, messages: event.messages, attempt: agent.attempt },
        });
        break;
      case 'model_reported':
        agent.reported = event.model;
        break;
      case 'message_end':
        if (event.message.role === 'assistant') this.answerModel(agent, event.message);
        break;
      case 'compaction_start':
        agent.compaction = { callId: randomUUID(), started: Date.now() };
        this.record(agent, {
          type: 'model.request', link: 'model/' + agent.compaction.callId,
          content: { callId: agent.compaction.callId, model: this.fixed, purpose: 'compaction' },
        });
        break;
      case 'compaction_end':
        this.endCompaction(agent, event);
        break;
      case 'auto_retry_start':
        agent.attempt = event.attempt + 1;
        this.record(agent, {
          type: 'model.retry',
          content: {
            outcome: 'scheduled', attempt: event.attempt, maxAttempts: event.maxAttempts,
            delayMs: event.delayMs, status: statusOf(event.errorMessage),
          },
        });
        this.emit({
          type: 'chat.retry', requestId: this.active?.id,
          attempt: event.attempt, maxAttempts: event.maxAttempts, delayMs: event.delayMs,
        });
        break;
      case 'auto_retry_end':
        agent.attempt = 1;
        this.record(agent, {
          type: 'model.retry',
          content: { outcome: event.success ? 'success' : 'failed', attempt: event.attempt },
        });
        this.emit({ type: 'chat.retry', requestId: this.active?.id, attempt: 0 });
        break;
      case 'tool_execution_start':
        this.startTool(agent, event);
        break;
      case 'tool_running': {
        // 허용을 기다리는 동안의 변경은 도구와 관계가 없으므로 실제로 실행할 때부터 알린다.
        const { id } = this.tool(agent, event.toolCallId);
        this.running.add(id);
        this.workspace.direct({
          tool: 'start', toolCallId: id, startedAt: event.startedAt, turnId: this.active?.id, agentId: agent.id,
        });
        break;
      }
      case 'tool_blocked':
        this.tool(agent, event.toolCallId).blocked = event.blocked;
        break;
      case 'file_changed':
        this.changeFile(agent, event);
        break;
      case 'tool_execution_end':
        this.endTool(agent, event);
        break;
      case 'agent_closed':
        this.record(agent, {
          type: 'agent.end',
          content: {
            reason: event.reason, text: event.text, usage: agent.usage,
            durationMs: Date.now() - agent.started,
          },
        });
        this.agents.delete(name);
        break;
    }
  }

  openAgent(name, { toolCallId, task }) {
    const parent = this.agents.get('main');
    const tool = this.tool(parent, toolCallId);
    const agent = {
      id: name, parentId: parent.id, link: 'agent/' + name, toolCallId: tool.id,
      attempt: 1, tools: new Map(), started: Date.now(),
    };
    this.agents.set(name, agent);
    this.record(agent, {
      type: 'agent.start', link: agent.link, parent: 'tool/' + tool.id,
      toolCallId: tool.id, content: { text: task },
    });
  }

  recordUsage(agent, raw) {
    const usage = usageOf(raw);
    agent.usage = add(agent.usage, usage);
    if (this.active) this.active.usage = add(this.active.usage, usage);
    return usage;
  }

  // Pi가 긴 대화를 줄이려고 부른 모델이다. 이 요청은 확장의 기록 지점을 거치지 않아 시작과 끝 이벤트로 남긴다.
  // 요약을 나누어 부르면 요청은 여럿이어도 기록은 하나이고 토큰은 합친 값이다.
  endCompaction(agent, { result, aborted }) {
    const { callId, started } = agent.compaction ?? {};
    if (!callId) return;
    agent.compaction = undefined;
    this.record(agent, {
      type: 'model.response', parent: 'model/' + callId,
      content: {
        callId, model: this.fixed, purpose: 'compaction',
        reason: aborted ? 'aborted' : result ? 'stop' : 'error',
        durationMs: Date.now() - started,
        usage: this.recordUsage(agent, result?.usage), text: result?.summary,
      },
    });
  }

  answerModel(agent, message) {
    const text = textOf(message);
    const callId = agent.call;
    agent.call = undefined;
    // 도구를 쓰다 취소하면 Pi가 요청 없이 '중단됨' 메시지를 하나 만든다. 모델의 답이 아니다.
    if (!callId && message.stopReason === 'aborted') return;
    this.record(agent, {
      type: 'model.response', ...(callId ? { parent: 'model/' + callId } : {}),
      content: {
        callId, model: message.model, responseModel: message.responseModel ?? agent.reported,
        reason: message.stopReason, status: statusOf(message.errorMessage),
        durationMs: message.durationMs, attempt: agent.attempt,
        usage: this.recordUsage(agent, message.usage), text,
      },
    });
    if (agent.id !== this.main || !this.active) return;
    this.active.reason = answerReasons[message.stopReason] ?? this.active.reason;
    if (text) this.active.text = text;
    // 응시를 시작할 때 정한 모델만 허용한다.
    if (message.model !== this.fixed) {
      this.emit({ type: 'error', code: 'MODEL', retryable: true });
      this.cancel(this.active.id);
    }
  }

  // 작업 폴더 밖의 경로는 폴더 기준으로 바꾸지 않는다. 필터가 절대 경로를 걸러 낸다.
  pathOf(path) {
    if (typeof path !== 'string') return undefined;
    const local = relative(this.directory, resolve(this.directory, path));
    return local.startsWith('..') || isAbsolute(local) ? path : local;
  }

  startTool(agent, { toolCallId, toolName, args }) {
    const tool = this.tool(agent, toolCallId);
    const path = this.pathOf(args?.path);
    Object.assign(tool, { name: toolNames[toolName] ?? 'other', command: args?.command, started: Date.now() });
    this.record(agent, {
      type: 'tool.call', toolCallId: tool.id, link: 'tool/' + tool.id,
      content: {
        tool: tool.name,
        ...(path ? { path } : {}),
        ...(toolName === 'bash' ? { command: args.command } : {}),
        ...(toolName === 'write' ? { changes: [{ removed: '', added: args.content }] } : {}),
        ...(toolName === 'edit'
          ? { changes: (args.edits ?? []).map((edit) => ({ removed: edit.oldText, added: edit.newText })) }
          : {}),
      },
    });
    const target = path ?? args?.command ?? args?.task ?? args?.pattern ?? '';
    tool.summary = summarizeTool(`${toolName} ${target}`);
    tool.step = {
      callId: tool.id, tool: toolName, target: summarizeTool(String(target)),
      ...(agent.toolCallId ? { parent: agent.toolCallId } : {}),
    };
    this.show(tool, 'in_progress');
  }

  show(tool, status) {
    // 앞의 값은 예전 웹도 읽는다. 뒤의 자세한 값은 새 풀이 화면만 쓴다.
    const step = { type: 'tool.progress', callId: tool.id, summary: tool.summary, status, ...tool.step };
    this.progress = [...this.progress.filter((item) => item.callId !== tool.id), step].slice(-20);
    const steps = this.active && this.turns.get(this.active.id)?.steps;
    if (steps) {
      const { type: _type, summary: _summary, ...kept } = step;
      const at = steps.findIndex((item) => item.callId === tool.id);
      if (at < 0) steps.push(kept);
      else steps[at] = kept;
    }
    this.emit(step);
  }

  keepDetail(callId, detail) {
    this.details.set(callId, detail);
    while (this.details.size > maxDetails) this.details.delete(this.details.keys().next().value);
  }

  /** 되돌리기와 고친 줄에 쓸 앞뒤 내용을 모은다. 글이 아니거나 너무 큰 파일은 경로만 남긴다. */
  keepChange(tool, path, before, after) {
    const turn = this.active && this.turns.get(this.active.id);
    const isText = before !== undefined && after !== undefined;
    if (isText) {
      Object.assign(tool.step ??= { callId: tool.id }, countLines(before ?? '', after ?? ''), { created: before === null });
      this.keepDetail(tool.id, { kind: 'change', path, before: before?.slice(0, maxDetail) ?? null, after: after?.slice(0, maxDetail) ?? null });
    }
    if (!turn) return;
    const first = turn.undo.get(path);
    const kept = { before: first ? first.before : before, after };
    turn.undo.set(path, kept);
    const isWhole = isText && kept.before !== undefined;
    if (isWhole && kept.before === kept.after) turn.files.delete(path);
    else turn.files.set(path, {
      path, created: kept.before === null,
      ...(isWhole ? countLines(kept.before ?? '', kept.after ?? '') : {}),
    });
  }

  changeFile(agent, { toolCallId, path, beforeSha256, afterSha256, before, after }) {
    const tool = this.tool(agent, toolCallId);
    const local = this.pathOf(path);
    this.keepChange(tool, local, before, after);
    const parent = 'write/' + tool.id;
    this.record(agent, {
      type: 'file.write', toolCallId: tool.id, parent: 'tool/' + tool.id, link: parent,
      content: { path: local, beforeSha256, afterSha256 },
    });
    this.workspace.direct({
      path: local, beforeSha256, afterSha256, actor: 'AI',
      toolCallId: tool.id, parent, turnId: this.active?.id, agentId: agent.id,
    });
    this.emit({ type: 'file.changed', path: local });
  }

  endTool(agent, { toolCallId, result, isError, durationMs }) {
    const tool = this.tool(agent, toolCallId);
    const parent = 'tool/' + tool.id;
    const output = result?.structuredContent?.output ?? textOf(result ?? {});
    if (tool.step) {
      const exitCode = result?.structuredContent?.exit_code;
      if (Number.isInteger(exitCode)) tool.step.exitCode = exitCode;
      if (tool.blocked) tool.step.blocked = tool.blocked;
      if (Number.isFinite(durationMs)) tool.step.durationMs = Math.round(durationMs);
      if (!this.details.has(tool.id) && output) {
        if (tool.name === 'read_file' && !isError) tool.step.lines = output.replace(/\n$/, '').split('\n').length;
        this.keepDetail(tool.id, { kind: 'text', text: output.slice(-maxDetail) });
      }
    }
    if (tool.name === 'run_command' && !tool.blocked) {
      const evidence = summarize(tool.command ?? '', output);
      if (evidence)
        this.write({ source: 'terminal', actor: 'AI', agentId: agent.id, toolCallId: tool.id, parent, ...evidence });
    }
    this.stopRunning(tool.id);
    this.record(agent, {
      type: 'tool.result', toolCallId: tool.id, parent,
      content: {
        tool: tool.name, outcome: isError ? 'error' : 'success', blocked: tool.blocked,
        exitCode: result?.structuredContent?.exit_code, durationMs,
      },
    });
    this.show(tool, isError ? 'failed' : 'completed');
    agent.tools.delete(toolCallId);
  }

  stopRunning(toolCallId) {
    if (this.running.delete(toolCallId))
      this.workspace.direct({ tool: 'end', toolCallId, endedAt: Date.now() });
  }

  finish(reason) {
    const turn = this.active;
    if (!turn) return;
    for (const id of [...this.running]) this.stopRunning(id);
    clearTimeout(turn.timer);
    this.record(this.agents.get('main'), {
      type: 'chat.answer',
      content: { text: turn.text, reason, durationMs: Date.now() - turn.started, usage: turn.usage },
    });
    if (turn.text) this.history.push({ requestId: turn.id, role: 'agent', text: turn.text });
    this.active = null;
    this.touched = Date.now();
    if (['interrupted', 'provider'].includes(reason)) this.retry = turn.id;
    const done = this.turns.get(turn.id);
    if (done) Object.assign(done, { endedAt: Date.now(), outcome: reason });
    this.emit({ type: 'chat.done', requestId: turn.id, reason, files: done ? filesOf(done) : [] });
    // 응시자가 멈췄거나 실패했으면 기다리던 요청을 저절로 보내지 않는다.
    if (this.queue.length && ['end_turn', 'max_tokens'].includes(reason)) setImmediate(() => this.next());
  }
  next() {
    if (this.active || !this.queue.length || !this.child) return;
    const [{ id }] = this.queue;
    try {
      this.takeQueued(id, 'now');
    } catch {
      this.emit({ type: 'error', code: 'BUSY', retryable: true });
    }
  }

  /**
   * 응시자의 말 가운데 Pi의 대화에서 같은 말을 찾는다. 도중에 전하려다 멈춘 말은 Pi에 없으므로
   * 차례로 맞춰 보고, 없으면 그 뒤의 첫 말을 돌려준다. 뒤에도 없으면 null이다.
   */
  async entryOf(requestId) {
    const lines = this.history.filter((line) => line.role === 'user');
    const from = lines.findIndex((line) => line.requestId === requestId);
    const { messages = [] } = await this.request({ type: 'get_fork_messages' });
    let at = 0;
    for (const message of messages) {
      const found = lines.findIndex((line, index) => index >= at && message.text.endsWith(line.text));
      if (found < 0) continue;
      if (found >= from) return message.entryId;
      at = found + 1;
    }
    return null;
  }
  async branch(entryId) {
    if (!entryId) return;
    const { cancelled } = await this.request({ type: 'fork', entryId });
    if (cancelled) throw failure('CLI');
    this.session = (await this.request({ type: 'get_state' })).sessionId;
  }

  /** 이 요청을 보내기 전의 대화와 파일로 돌아간다. 그 뒤에 다른 사람이 고친 파일은 그대로 둔다. */
  async undo(requestId) {
    if (this.active) throw failure('BUSY');
    if (!this.turns.has(requestId)) throw failure('INPUT');
    this.open();
    await this.branch(await this.entryOf(requestId));
    const ids = [...this.turns.keys()];
    const dropped = ids.slice(ids.indexOf(requestId)).reverse();
    const kept = new Set();
    let restored = 0;
    for (const id of dropped) {
      for (const [path, { before, after }] of this.turns.get(id).undo) {
        if (kept.has(path)) continue;
        // 실행 명령이 바꾼 파일은 여기에 없다. 글이 아닌 파일은 앞 내용을 모른다.
        if (before === undefined || after === undefined || !(await this.workspace.restore(path, before, after))) kept.add(path);
        else restored++;
      }
      this.turns.delete(id);
    }
    const at = this.history.findIndex((line) => line.role === 'user' && line.requestId === requestId);
    this.history.splice(at);
    this.progress = [];
    this.interrupted = false;
    this.record({ id: this.main }, {
      type: 'session.undo', source: 'web', actor: 'USER', parent: 'prompt/' + requestId,
      content: { requestId, restored, kept: kept.size },
    });
    this.emit({ type: 'chat.sync', ...this.sync() });
    this.emit({ type: 'chat.undone', requestId, kept: [...kept] });
    if (restored) this.emit({ type: 'file.changed' });
  }

  /** 다른 워크트리로 옮긴다. Pi의 대화는 폴더에 묶여 있으므로 새 폴더에서 베껴 이어 간다. */
  move(tree, directory) {
    if (this.active) throw failure('BUSY');
    if (tree === this.tree) return;
    this.close();
    if (this.history.length) {
      this.fork = this.session;
      this.session = randomUUID();
    }
    Object.assign(this, { tree, directory });
    // 고친 파일은 그때의 워크트리에 있다. 옮긴 뒤에는 앞의 요청을 되돌릴 때 대화만 돌아간다.
    for (const turn of this.turns.values()) turn.undo = new Map();
  }

  /** 다른 세션이 requestId의 답까지 이어받을 때 넘겨줄 것 */
  copyUntil(requestId) {
    const ids = [...this.turns.keys()];
    const at = this.history.findLastIndex((line) => line.requestId === requestId);
    if (at < 0 || this.active?.id === requestId) throw failure('INPUT');
    const last = ids.indexOf(requestId);
    // 고친 파일은 원래 세션에서만 되돌린다.
    const turns = last < 0 ? [] : ids.slice(0, last + 1)
      .map((id) => [id, { ...this.turns.get(id), undo: new Map(), files: new Map(this.turns.get(id).files), copied: true }]);
    return {
      session: this.session, tree: this.tree, history: this.history.slice(0, at + 1).map((line) => ({ ...line })),
      next: this.history.slice(at + 1).find((line) => line.role === 'user')?.requestId,
      turns: new Map(turns), details: new Map(this.details),
      isStarted: this.history.length > 0,
    };
  }

  close() {
    const child = this.child;
    this.child = null;
    this.decisions.clear();
    this.dropRequests();
    if (this.active) this.finish(this.active.cancelled ? 'cancelled' : 'interrupted');
    if (!child?.pid) return;
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
}
