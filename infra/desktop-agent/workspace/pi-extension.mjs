// Pi 안에서 돌아가는 확장이다. 실행 전 확인, 기록, 하위 에이전트를 맡는다.
// Pi의 표준 출력으로만 Runner와 이야기한다. 작업 공간에 로그 파일을 만들지 않으므로 AI가 고칠 수 없다.
import { isUtf8 } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  createAgentSession,
  createBashToolDefinition,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
} from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { privateTarget } from './hook-signal.mjs';
import { channel, keyVariable } from './pi-channel.mjs';

const writers = ['write', 'edit'];
const forwarded = [
  'message_end', 'tool_execution_start', 'tool_execution_end',
  'auto_retry_start', 'auto_retry_end', 'compaction_start', 'compaction_end',
];
const maxAgents = 4;

const maxText = 1024 * 1024;
const absent = { hash: null, text: null };
/** 되돌리기와 고친 줄 표시에 쓸 내용도 함께 읽는다. 큰 파일이나 글이 아닌 파일은 해시만 남긴다. */
async function readState(path) {
  let data;
  try {
    data = await readFile(path);
  } catch (error) {
    if (error.code === 'ENOENT') return absent;
    throw error;
  }
  const isText = data.length <= maxText && !data.includes(0) && isUtf8(data);
  return { hash: createHash('sha256').update(data).digest('hex'), text: isText ? data.toString() : undefined };
}
// 파일을 고치는 도구는 경로만 본다. 파일 내용에 '.env'라는 글자가 있다고 막으면 안 된다.
const target = ({ toolName, input }) =>
  toolName === 'bash' ? String(input.command ?? '') : String(input.path ?? '');

/** 메인과 하위 에이전트에 똑같이 붙인다. 하위 에이전트에서만 빠지는 기록이나 승인이 없어야 한다. */
function observe(pi, agentId, connection) {
  const post = (event) =>
    connection.ui?.notify(channel + JSON.stringify({ agentId, event }));
  const before = new Map();
  let callId;
  // 게이트웨이 로그와 우리 기록을 같은 번호로 잇는다.
  pi.on('before_provider_headers', (event) => {
    callId ??= randomUUID();
    event.headers['x-sphinx-call'] = callId;
  });
  pi.on('before_provider_request', (event, ctx) => {
    const id = (callId ??= randomUUID());
    post({
      type: 'model_request', callId: id, model: ctx.model?.id,
      messages: (event.payload?.messages ?? event.payload?.input)?.length,
    });
  });
  // Responses 형식에서는 Pi가 실제로 답한 모델을 메시지에 넣지 않으므로 원래 응답에서 읽는다.
  let reported;
  pi.on('provider_stream_event', (event) => {
    const model = event.data?.model ?? event.data?.response?.model;
    if (typeof model !== 'string' || model === reported) return;
    reported = model;
    post({ type: 'model_reported', model });
  });
  pi.on('message_end', (event) => {
    if (event.message.role !== 'assistant') return;
    callId = undefined;
    reported = undefined;
  });
  pi.on('tool_call', async (event, ctx) => {
    if (privateTarget.test(target(event))) {
      post({ type: 'tool_blocked', toolCallId: event.toolCallId, blocked: 'restricted' });
      return { block: true, reason: '인증 정보와 실행기 설정에 접근할 수 없습니다.' };
    }
    if (process.env.SPHINX_APPROVAL !== 'auto' && ['bash', ...writers].includes(event.toolName)) {
      const allowed = await connection.ui?.confirm(
        channel,
        JSON.stringify({ agentId, toolCallId: event.toolCallId, tool: event.toolName, target: target(event) }),
        { signal: ctx.signal },
      );
      if (!allowed) {
        post({
          type: 'tool_blocked', toolCallId: event.toolCallId,
          blocked: ctx.signal?.aborted ? 'cancelled' : 'denied',
        });
        return { block: true, reason: '응시자가 실행을 허용하지 않았습니다.' };
      }
    }
    if (['bash', ...writers].includes(event.toolName))
      post({ type: 'tool_running', toolCallId: event.toolCallId, startedAt: Date.now() });
    if (writers.includes(event.toolName)) {
      const path = resolve(ctx.cwd, target(event));
      before.set(event.toolCallId, { path, ...(await readState(path).catch(() => ({}))) });
    }
  });
  pi.on('tool_result', async (event) => {
    const change = before.get(event.toolCallId);
    if (!change) return;
    before.delete(event.toolCallId);
    const after = await readState(change.path).catch(() => ({}));
    if (change.hash === undefined || after.hash === undefined || change.hash === after.hash) return;
    post({
      type: 'file_changed', toolCallId: event.toolCallId, path: change.path,
      beforeSha256: change.hash, afterSha256: after.hash, before: change.text, after: after.text,
    });
  });
}

// AI가 실행하는 명령에는 게이트웨이 키를 넘기지 않는다.
function guardedBash(cwd) {
  return createBashToolDefinition(cwd, {
    spawnHook: (context) => {
      const env = { ...context.env };
      delete env[keyVariable];
      return { ...context, env };
    },
  });
}

async function delegate(task, { signal, ctx, connection, toolCallId }) {
  const agentId = randomUUID();
  const { cwd } = ctx;
  const agentDir = process.env.PI_CODING_AGENT_DIR;
  const post = (event) =>
    connection.ui?.notify(channel + JSON.stringify({ agentId, event }));
  const settingsManager = SettingsManager.create(cwd, agentDir, { projectTrusted: false });
  const resourceLoader = new DefaultResourceLoader({
    cwd, agentDir, settingsManager,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true,
    extensionFactories: [{ name: 'sphinx', factory: (pi) => observe(pi, agentId, connection) }],
  });
  await resourceLoader.reload();
  const { session } = await createAgentSession({
    cwd, agentDir, settingsManager, resourceLoader,
    model: ctx.model, thinkingLevel: ctx.thinkingLevel,
    sessionManager: SessionManager.inMemory(cwd),
    customTools: [guardedBash(cwd)],
  });
  const stop = () => void session.abort().catch(() => undefined);
  const unsubscribe = session.subscribe((event) => {
    if (forwarded.includes(event.type)) post(event);
  });
  post({ type: 'agent_opened', toolCallId, task });
  try {
    await session.bindExtensions({});
    signal?.addEventListener('abort', stop, { once: true });
    if (!signal?.aborted) await session.prompt(task, { expandPromptTemplates: false });
    const last = session.messages.findLast((message) => message.role === 'assistant');
    const reason = signal?.aborted ? 'aborted' : (last?.stopReason ?? 'error');
    const text = session.getLastAssistantText() ?? '';
    post({ type: 'agent_closed', reason, text });
    return { reason, text };
  } catch (error) {
    post({ type: 'agent_closed', reason: signal?.aborted ? 'aborted' : 'error', text: '' });
    throw error;
  } finally {
    signal?.removeEventListener('abort', stop);
    unsubscribe();
    session.dispose();
  }
}

export default function (pi) {
  const connection = { ui: null };
  pi.on('session_start', (_event, ctx) => { connection.ui = ctx.ui; });
  observe(pi, 'main', connection);
  pi.registerTool(guardedBash(process.cwd()));
  let active = 0;
  pi.registerTool({
    name: 'subagent',
    label: '하위 에이전트',
    description:
      'Delegate a self-contained task to a separate agent with its own context. ' +
      'It can read, edit and run commands in the same workspace. Returns its final answer.',
    promptSnippet: 'Delegate a self-contained task to a separate agent',
    parameters: Type.Object({
      task: Type.String({ description: 'Complete instructions. The agent cannot see this conversation.' }),
    }),
    async execute(toolCallId, { task }, signal, _onUpdate, ctx) {
      if (active >= maxAgents) throw new Error(`At most ${maxAgents} agents can run at once.`);
      active++;
      try {
        const { reason, text } = await delegate(task, { signal, ctx, connection, toolCallId });
        return {
          content: [{ type: 'text', text: text || `The agent stopped without an answer (${reason}).` }],
          details: undefined,
          isError: reason !== 'stop',
        };
      } finally {
        active--;
      }
    },
  });
}
