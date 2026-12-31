import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { clean, redactText } from './privacy.mjs';
import { createInterface } from 'node:readline';
import { failure } from './local-link.mjs';
import { root } from './files.mjs';

function numericUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined;
  const keys = ['inputTokens', 'outputTokens', 'totalTokens', 'cachedReadTokens', 'cachedWriteTokens', 'thoughtTokens'];
  return Object.fromEntries(keys.filter((key) => Number.isSafeInteger(usage[key]))
    .map((key) => [key, usage[key]]));
}

export const cli = {
  executable: '/opt/cli/bin/agy',
  login: ['login', '--no-browser'],
  logout: ['logout'],
  status: ['login', '--status'],
  chat: ['acp'],
  uid: 11000,
  gid: 12000,
  home: '/home/agent',
};
export function environment(name, home) {
  const proxy = process.env.WORKSPACE_OUTBOUND_PROXY;
  return {
    ...(proxy ? {
      HTTPS_PROXY: proxy, HTTP_PROXY: proxy, https_proxy: proxy, http_proxy: proxy,
      NO_PROXY: 'localhost,127.0.0.1', no_proxy: 'localhost,127.0.0.1',
    } : {}),
    HOME: home,
    USER: name,
    LOGNAME: name,
    TERM: 'xterm-256color',
    LANG: 'C.UTF-8',
    PATH: '/opt/cli/bin:/opt/python/bin:/usr/local/bin:/usr/bin:/bin',
    VIRTUAL_ENV: '/opt/python',
    NPM_CONFIG_PREFIX: home + '/.local',
    PYTHONUNBUFFERED: '1',
  };
}
export const cliOptions = {
  cwd: cli.home,
  uid: cli.uid,
  gid: cli.gid,
  env: environment('agent', cli.home),
};
export function account(args, executable = cli.executable) {
  return new Promise((resolve) => {
    // 인증 출력은 수집하거나 전달하지 않는다. 로그인 성공 여부는 공식 명령 종료 코드로 확인한다.
    const child = spawn(executable, args, {
      ...cliOptions,
      stdio: 'ignore',
      timeout: 10000,
      killSignal: 'SIGKILL',
    });
    child.once('error', () => resolve(false));
    child.once('exit', (code) => resolve(code === 0));
  });
}
function options(session) {
  const select = session.configOptions?.find(
    (option) =>
      option.type === 'select' &&
      (option.category === 'model' || option.id === 'model'),
  );
  const ids =
    select?.options?.flatMap((o) =>
      (o.options ?? [o]).map((item) => item.value),
    ) ??
    session.models?.availableModels?.map((m) => m.modelId) ??
    [];
  const current = select?.currentValue ?? session.models?.currentModelId;
  return {
    id: select?.id,
    values: [
      ...new Set(
        [...ids, current].filter((v) => typeof v === 'string' && v.length > 0),
      ),
    ],
    current,
  };
}

export class Antigravity {
  constructor(emit, record) {
    this.emit = emit;
    this.record = record;
    this.pending = new Map();
    this.decisions = new Map();
    this.seen = new Set();
    this.history = [];
    this.nextId = 1;
    this.models = [];
    this.restarts = 0;
  }
  write(frame) {
    if (!this.child?.stdin.writable) throw failure('CLI');
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...frame }) + '\n');
  }
  notify(method, params) {
    this.write({ method, params });
  }
  rpc(method, params, timeout = 20000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const done = (frame) => {
        clearTimeout(timer);
        this.pending.delete(id);
        if (frame.error)
          reject(
            failure(frame.error.code === -32000 ? 'LOGIN_REQUIRED' : 'CLI'),
          );
        else resolve(frame.result);
      };
      const timer = timeout
        ? setTimeout(() => done({ error: {} }), timeout)
        : undefined;
      this.pending.set(id, done);
      try {
        this.write({ id, method, params });
      } catch {
        done({ error: {} });
      }
    });
  }
  sync() {
    return {
      models: this.models,
      model: this.fixed,
      active: this.active?.id ?? null,
      partial: this.active?.text ?? '',
      messages: this.history.slice(-100),
      permissions: [...this.decisions.values()].map(({ callId, summary }) => ({
        callId,
        summary,
      })),
      interrupted: this.interrupted ?? false,
      progress: this.progress ?? [],
    };
  }
  async open() {
    if (this.opening) return this.opening;
    if (this.child && this.session) return;
    this.opening = this.initialize()
      .catch((error) => {
        this.close(false);
        throw error;
      })
      .finally(() => {
        this.opening = null;
      });
    return this.opening;
  }
  async initialize() {
    const child = spawn(cli.executable, cli.chat, {
      ...cliOptions,
      cwd: root,
      detached: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.child = child;
    child.stdin.on('error', () => undefined);
    const lost = () => {
      if (this.child !== child) return;
      this.child = null;
      this.resetPending();
      this.interrupted = true;
      this.emit({ type: 'cli.interrupted' });
      if (this.session && !this.stopping) {
        const delay = Math.min(15000, 1000 * 2 ** Math.min(4, this.restarts++));
        clearTimeout(this.restart);
        this.restart = setTimeout(() => {
          if (!this.stopping)
            void this.open().catch(() =>
              this.emit({ type: 'error', code: 'CLI', retryable: true }),
            );
        }, delay);
      }
    };
    child.once('error', lost);
    child.once('exit', lost);
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on('line', (line) => {
      if (this.child !== child) return;
      try {
        this.frame(JSON.parse(line));
      } catch {
        /* 프로토콜 외부 출력은 저장하지 않는다. */
      }
    });
    const init = await this.rpc('initialize', {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
      clientInfo: { name: 'sphinx', version: '1.0.0' },
    });
    const params = { cwd: root, mcpServers: [] };
    let info;
    if (this.session && init.agentCapabilities?.loadSession) {
      this.loading = true;
      try {
        info = await this.rpc('session/load', {
          ...params,
          sessionId: this.session,
        });
      } catch {
        this.session = null;
      } finally {
        this.loading = false;
      }
    }
    if (!info) {
      info = await this.rpc('session/new', params);
      this.session = info.sessionId;
    }
    if (!this.session) throw failure('CLI');
    this.settings = options(info);
    this.models = this.settings.values;
    if (this.fixed) await this.select(this.fixed);
    this.restarts = 0;
    this.stopping = false;
    this.emit({ type: 'cli.ready', models: this.models });
  }
  async select(model) {
    if (!this.models.includes(model) || (this.fixed && this.fixed !== model))
      throw failure('MODEL');
    if (this.settings.current !== model) {
      if (this.settings.id) {
        const response = await this.rpc('session/set_config_option', {
          sessionId: this.session,
          configId: this.settings.id,
          value: model,
        });
        const confirmed = options(response);
        if (confirmed.current !== model) throw failure('MODEL');
        this.settings = confirmed;
      } else {
        await this.rpc('session/set_model', {
          sessionId: this.session,
          modelId: model,
        });
        this.settings.current = model;
      }
    }
    this.fixed = model;
  }
  calls=new Map();
  agentId=randomUUID();
  callAlias(raw) {
    if(typeof raw!=='string'||!raw) return randomUUID();
    if(!this.calls.has(raw)) this.calls.set(raw,randomUUID());
    return this.calls.get(raw);
  }
  frame(frame) {
    if (frame.id !== undefined && !frame.method) {
      this.pending.get(frame.id)?.(frame);
      return;
    }
    const params = frame.params ?? {};
    if (frame.method === 'session/request_permission') {
      const callId = randomUUID();
      const summary = clean(String(params.toolCall?.title ?? '도구 실행 승인')).slice(
        0,
        2048,
      );
      this.decisions.set(callId, {
        callId,
        id: frame.id,
        toolCallId:this.callAlias(params.toolCall?.toolCallId),
        requestId:this.active?.id,
        summary,
        options: params.options ?? [],
      });
      this.emit({ type: 'tool.request', callId, summary });
      return;
    }
    if (frame.id !== undefined) {
      this.write({
        id: frame.id,
        error: { code: -32601, message: 'Unsupported method' },
      });
      return;
    }
    if (
      this.loading ||
      frame.method !== 'session/update' ||
      params.sessionId !== this.session
    )
      return;
    const u = params.update;
    if (u?.sessionUpdate === 'config_option_update') {
      const settings = options(u);
      if (this.fixed && settings.current && settings.current !== this.fixed) {
        this.cancel(this.active?.id);
        this.close(false);
        this.emit({ type: 'error', code: 'MODEL', retryable: true });
      }
      return;
    }
    if (!this.active) return;
    const requestId = this.active.id;
    if (
      u?.sessionUpdate === 'agent_message_chunk' &&
      u.content?.type === 'text' &&
      typeof u.content.text === 'string'
    ) {
      this.active.text += u.content.text;
      this.emit({
        type: 'chat.delta',
        requestId,
        index: this.active.index++,
        text: u.content.text,
      });
    } else if (['tool_call', 'tool_call_update'].includes(u?.sessionUpdate)) {
      const step = {
        type: 'tool.progress',
        callId: this.callAlias(u.toolCallId),
        summary: clean(String(u.title ?? '')).slice(0, 2048),
        status: ['pending','in_progress','completed','failed'].includes(u.status)
          ? u.status : 'pending',
      };
      this.progress = [
        ...(this.progress ?? []).filter((s) => s.callId !== step.callId),
        step,
      ].slice(-20);
      this.emit(step);
      this.record({
        type: 'tool.progress',
        source: 'acp',
        actor: 'AI',
        toolCallId:step.callId,
        parent:'prompt/'+requestId,
        agentId:this.agentId,
        content: { status: step.status, requestId },
      });
    } else if (u?.sessionUpdate === 'usage_update') {
      this.record({
        type: 'chat.usage',
        source: 'acp',
        actor: 'AI',
        parent:'prompt/'+requestId,
        agentId:this.agentId,
        content: { requestId, used:u.used, size:u.size, model:this.fixed },
      });
    }
  }
  decide(callId, allow) {
    const decision = this.decisions.get(callId);
    if (!decision) return;
    this.decisions.delete(callId);
    const option = decision.options.find(
      (o) => o.kind === (allow ? 'allow_once' : 'reject_once'),
    );
    const outcome = option
      ? { outcome: 'selected', optionId: option.optionId }
      : { outcome: 'cancelled' };
    this.write({ id: decision.id, result: { outcome } });
    this.record({
      type: 'tool.decision',
      source: 'web',
      actor: 'USER',
      toolCallId:decision.toolCallId,
      parent:decision.requestId ? 'prompt/'+decision.requestId : undefined,
      content: { allow: allow && !!option },
    });
    this.emit({ type: 'tool.resolved', callId });
  }
  async prompt(requestId, input) {
    if (this.seen.has(requestId)) {
      this.emit({ type: 'chat.sync', ...this.sync() });
      return;
    }
    if (this.active) throw failure('BUSY');
    if (!this.fixed) throw failure('MODEL');
    const text = redactText(input);
    if (!text?.trim()) throw failure('SENSITIVE');
    await this.open();
    if (!this.session) throw failure('CLI');
    this.seen.add(requestId);
    this.interrupted = false;
    this.progress = [];
    const turn = { id: requestId, text: '', index: 0, started:Date.now() };
    this.active = turn;
    this.history.push({ requestId, role: 'user', text });
    this.emit({ type: 'chat.accepted', requestId, text });
    this.record({
      type: 'chat.send',
      source: 'acp',
      actor: 'USER',
      link: 'prompt/' + requestId,
      agentId:this.agentId,
      content: { requestId, text, model: this.fixed },
    });
    const prompt = [{ type: 'text', text }];
    if (this.newTask) {
      prompt.unshift({
        type: 'text',
        text: '기존 작업이 복원되었습니다. 현재 작업 폴더의 파일을 기준으로 이어서 작업하세요. 이전 명령을 자동 실행하지 마세요.',
      });
      this.newTask = false;
    }
    // 긴 작업은 접속과 분리한다. 다음 입력이나 재접속으로 프롬프트를 다시 보내지 않는다.
    void this.rpc(
      'session/prompt',
      { sessionId: this.session, prompt },
      0,
    ).then(
      (result) => this.end(turn, result.stopReason ?? 'end_turn', result.usage),
      () => this.end(turn, 'interrupted'),
    );
  }
  end(turn, reason, usage) {
    if (this.active !== turn) return;
    // 조각 경계에서 나뉜 인증 값도 완성된 답변 기준으로 한 번에 가린다.
    turn.text = clean(turn.text);
    if (turn.text)
      this.history.push({ requestId: turn.id, role: 'agent', text: turn.text });
    this.record({
      type: 'chat.answer',
      source: 'acp',
      actor: 'AI',
      parent: 'prompt/' + turn.id,
      agentId:this.agentId,
      content: {
        requestId: turn.id,
        text: turn.text,
        reason,
        model: this.fixed,
        durationMs: Date.now()-turn.started,
        usage: numericUsage(usage),
      },
    });
    this.emit({ type: 'chat.done', requestId: turn.id, reason });
    this.active = null;
    this.decisions.clear();
  }
  cancel(requestId) {
    if (!this.active || this.active.id !== requestId) return;
    for (const id of this.decisions.keys()) this.decide(id, false);
    this.notify('session/cancel', { sessionId: this.session });
  }
  resetPending() {
    for (const done of this.pending.values()) done({ error: {} });
    this.decisions.clear();
  }
  close(reset = true) {
    this.stopping = true;
    clearTimeout(this.restart);
    const child = this.child;
    this.child = null;
    this.resetPending();
    if (child?.pid) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill();
      }
    }
    if (reset) {
      this.session = null;
      this.models = [];
      this.settings = null;
    }
  }
}
