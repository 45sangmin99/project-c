import { createHash } from 'node:crypto';
import { redactText } from './privacy.mjs';

// 원문이나 임의 문자열은 IPC 경계를 넘기지 않는다. 새 도구 이름도 검토 전에는 other로 묶는다.
const names = new Set([
  'run_command', 'command_status', 'send_command_input', 'view_file',
  'read_file', 'list_dir', 'list_directory', 'find_by_name', 'search_file',
  'grep_search', 'write_to_file', 'write_file', 'replace_file_content',
  'multi_replace_file_content', 'edit_file', 'search_web', 'read_url_content',
  'view_content_chunk', 'view_code_item', 'view_file_outline', 'task_boundary',
  'generate_image', 'browser_subagent', 'other',
]);
export const hookSocket = '/run/sphinx-agent/events.sock';

// 공급사별 훅 스키마를 동일한 도구 분류로 바꾼 뒤 원문은 버린다.
const nativeTools = new Map(Object.entries({
  Bash: 'run_command', exec_command: 'run_command', shell_command: 'run_command',
  write_stdin: 'send_command_input', Read: 'read_file', Write: 'write_file',
  Edit: 'edit_file', MultiEdit: 'edit_file', apply_patch: 'edit_file',
  Glob: 'find_by_name', Grep: 'grep_search', WebSearch: 'search_web',
  WebFetch: 'read_url_content', Agent: 'task_boundary', Task: 'task_boundary',
}));
const native = (provider) => provider === 'codex' || provider === 'claude';

export function signalFor(hook, provider = 'antigravity') {
  const cli = native(provider);
  if (!cli && provider !== 'antigravity') return null;
  const event = cli ? hook?.hook_event_name : hook?.hookEventName;
  if ((provider === 'codex' && event === 'Interrupt') ||
      (provider === 'claude' && event === 'StopFailure')) return { event: 'Stop', provider };
  if (event === 'Stop' || (cli && event === 'UserPromptSubmit')) return { event, provider };
  const failed = provider === 'claude' && event === 'PostToolUseFailure';
  if (event !== 'PreToolUse' && event !== 'PostToolUse' && !failed) return null;
  const name = cli ? hook.tool_name : hook.toolCall?.name;
  if (typeof name !== 'string') return null;
  const tool = cli ? (nativeTools.get(name) ?? 'other') : names.has(name) ? name : 'other';
  const session = cli ? hook.session_id : hook.conversationId;
  const id = cli ? hook.tool_use_id : hook.toolCall?.id;
  const key = typeof id === 'string' && id.length > 0
    ? createHash('sha256').update(JSON.stringify([provider, session, id])).digest('hex')
    : null;
  return {
    provider, event: failed ? 'PostToolUse' : event, tool, key,
    failed: failed || (event === 'PostToolUse' && !!(hook.error || hook.tool_response?.is_error)),
  };
}

export const privateTarget =
  /(?:^|[\\/"'\s])(?:\.codex|\.claude(?:\.json)?|\.credentials\.json|\.gemini|\.antigravity|\.agy|\.ssh|\.aws|\.netrc|\.npmrc|\.env(?:\.[\w.-]+)?|credentials\.json|auth\.json|oauth_creds\.json|\.git-credentials)(?=[\\/"'\s]|$)|\/(?:home\/agent|proc|run\/sphinx(?:-agent)?)(?=[/"'\s]|$)|\b(?:agy|codex|claude)\s+(?:auth|login|logout|setup-token)\b/i;

export function responseFor(hook, provider = 'antigravity', model) {
  const cli = native(provider);
  const event = cli ? hook?.hook_event_name : hook?.hookEventName;
  if (provider === 'codex' && event === 'UserPromptSubmit' &&
      (!model || hook.model !== model)) {
    return { decision: 'block', reason: '응시를 시작할 때 정한 모델로 돌아가세요.' };
  }
  // 공식 PTY에서 직접 입력한 프롬프트는 훅으로 교체할 수 없다. 원문을 재출력하거나 재전송하지 않는다.
  if (cli && event === 'UserPromptSubmit' &&
      (typeof hook.prompt !== 'string' || redactText(hook.prompt) !== hook.prompt)) {
    return {
      decision: 'block',
      reason: '민감한 내용이 감지됐습니다. 아래 질문 입력칸에서 가려서 보내세요.',
      ...(provider === 'claude' ? { hookSpecificOutput: { hookEventName: event, suppressOriginalPrompt: true } } : {}),
    };
  }
  if (event !== 'PreToolUse') return {};
  const args = cli ? hook.tool_input : hook.toolCall?.args;
  if (!privateTarget.test(JSON.stringify(args ?? {}))) return {};
  const reason = '인증 정보와 실행기 설정에 접근할 수 없습니다.';
  return cli
    ? { hookSpecificOutput: { hookEventName: event, permissionDecision: 'deny', permissionDecisionReason: reason } }
    : { decision: 'deny', reason };
}

// 소켓으로 수신한 값도 다시 검사하고 허용된 필드로 새 이벤트를 만든다.
export function eventFor(signal) {
  if (!native(signal?.provider) && signal?.provider !== 'antigravity') return null;
  if (signal.event === 'UserPromptSubmit' && native(signal.provider)) {
    return { actor: 'USER', source: 'hook', type: 'prompt.submit', content: {} };
  }
  const base = { actor: 'AI', source: 'hook' };
  if (signal?.event === 'Stop') {
    return { ...base, type: 'agent.stop', content: {} };
  }
  const before = signal?.event === 'PreToolUse';
  if (!before && signal?.event !== 'PostToolUse') return null;
  if (!names.has(signal.tool) || typeof signal.failed !== 'boolean') return null;
  if (signal.key !== null &&
      (typeof signal.key !== 'string' || !/^[a-f0-9]{64}$/.test(signal.key))) return null;
  const id = signal.key ? 'tool/' + signal.key : undefined;
  return before
    ? { ...base, type: 'tool.call', content: { tool: signal.tool }, link: id }
    : { ...base, type: 'tool.result', content: { tool: signal.tool, outcome: signal.failed ? 'error' : 'success' }, parent: id };
}
