// Pi를 RPC로 실행하고 나온 일을 화면과 응시 기록으로 옮긴다. 화면 쪽 모양은 Raon, Antigravity와 같다.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import { access, chmod, mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { cli, environment } from './antigravity.mjs';
import { root } from './files.mjs';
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
const answerReasons = { stop: 'end_turn', length: 'max_tokens', error: 'provider', aborted: 'cancelled' };

export const piProgram = {
  executable: '/usr/local/bin/node',
  script: '/opt/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js',
  settings: '/opt/pi/agent',
  sessions: '/home/agent/.sphinx-pi',
  uid: cli.uid,
  gid: cli.gid,
  env: environment('agent', cli.home),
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

  /** workspace.direct는 파일 변경을 바로 확인하라고 Sidecar에 알린다. */
  constructor(emit, record, workspace, { program = piProgram, directory = root, models, key = 'managed', approval = 'ask' }) {
    Object.assign(this, { emit, workspace, program, directory, models, key, approval });
    this.write = record;
  }

  sync() {
    return {
      models: this.models, model: this.fixed, active: this.active?.id ?? null,
      partial: this.active?.partial ?? '', messages: this.history.slice(-100),
      permissions: [...this.decisions.values()].map(({ callId, summary }) => ({ callId, summary })),
      progress: this.progress, interrupted: this.interrupted,
    };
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
      '--session-dir', program.sessions, '--session-id', this.session,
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
    this.agents = new Map([['main', { id: this.main, attempt: 1, tools: new Map() }]]);
    child.stdin.on('error', () => undefined);
    const lost = () => {
      if (this.child !== child) return;
      this.child = null;
      this.decisions.clear();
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
  }

  send(command) {
    if (!this.child?.stdin.writable) throw failure('CLI');
    this.child.stdin.write(JSON.stringify(command) + '\n');
  }

  record(agent, event) {
    const turn = this.active;
    this.write({
      source: 'runner', actor: 'AI', agentId: agent.id,
      ...(agent.parentId ? { parentAgentId: agent.parentId } : {}),
      parent: agent.link ?? (turn ? 'prompt/' + turn.id : undefined),
      ...event,
      content: { ...(turn ? { requestId: turn.id } : {}), ...event.content },
    });
  }

  prompt(id, input, previous = [], retryOf) {
    if (this.seen.has(id)) return this.emit({ type: 'chat.sync', ...this.sync() });
    if (this.active) return this.steer(id, input);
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
    this.history.push({ requestId: id, role: 'user', text });
    this.emit({ type: 'chat.accepted', requestId: id, text });
    this.record(this.agents.get('main'), {
      type: 'chat.send', actor: 'USER', link: 'prompt/' + id, parent: undefined,
      content: { requestId: id, text, ...(retried ? { retryOf } : {}) },
    });
    this.send({ id: 'prompt/' + id, type: 'prompt', message: context + text });
  }

  /** AI가 일하는 도중에 보낸 말이다. 지금 도구가 끝나면 AI가 읽는다. */
  steer(id, input) {
    const turn = this.active;
    if (!turn || turn.cancelled) throw failure('BUSY');
    const text = safePrompt(input);
    this.seen.add(id);
    this.history.push({ requestId: id, role: 'user', text });
    this.emit({ type: 'chat.accepted', requestId: id, text });
    this.record(this.agents.get('main'), {
      type: 'chat.send', actor: 'USER', content: { requestId: id, text, steer: true },
    });
    this.send({ id: 'steer/' + id, type: 'steer', message: text });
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

  decide(callId, allow) {
    const decision = this.answer(callId, allow);
    if (!decision) return;
    this.record(decision.agent, {
      type: 'tool.decision', actor: 'USER', toolCallId: decision.toolCallId,
      parent: 'tool/' + decision.toolCallId, content: { allow },
    });
  }

  receive(frame) {
    if (frame.type === 'extension_ui_request') return this.receiveExtension(frame);
    if (frame.type === 'response') {
      if (frame.success === false && frame.id === 'prompt/' + this.active?.id) this.finish('interrupted');
      return;
    }
    if (frame.type === 'message_update') {
      const update = frame.assistantMessageEvent;
      const turn = this.active;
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
        break;
      case 'auto_retry_end':
        agent.attempt = 1;
        this.record(agent, {
          type: 'model.retry',
          content: { outcome: event.success ? 'success' : 'failed', attempt: event.attempt },
        });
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
      id: name, parentId: parent.id, link: 'agent/' + name,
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
    tool.summary = summarizeTool(`${toolName} ${path ?? args?.command ?? args?.task ?? ''}`);
    this.show(tool, 'in_progress');
  }

  show(tool, status) {
    const step = { type: 'tool.progress', callId: tool.id, summary: tool.summary, status };
    this.progress = [...this.progress.filter((item) => item.callId !== tool.id), step].slice(-20);
    this.emit(step);
  }

  changeFile(agent, { toolCallId, path, beforeSha256, afterSha256 }) {
    const tool = this.tool(agent, toolCallId);
    const local = this.pathOf(path);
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
    if (tool.name === 'run_command' && !tool.blocked) {
      const output = result?.structuredContent?.output ?? textOf(result ?? {});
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
    if (['interrupted', 'provider'].includes(reason)) this.retry = turn.id;
    this.emit({ type: 'chat.done', requestId: turn.id, reason });
  }

  close() {
    const child = this.child;
    this.child = null;
    this.decisions.clear();
    if (this.active) this.finish(this.active.cancelled ? 'cancelled' : 'interrupted');
    if (!child?.pid) return;
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
}
