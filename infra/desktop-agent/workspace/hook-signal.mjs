import { createHash } from 'node:crypto';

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

export function signalFor(hook) {
  const event = hook?.hookEventName;
  if (event === 'Stop') return { event };
  if (event !== 'PreToolUse' && event !== 'PostToolUse') return null;
  const call = hook.toolCall;
  if (!call || typeof call.name !== 'string') return null;
  const tool = names.has(call.name) ? call.name : 'other';
  // 연결용 값은 로그의 content에 쓰지 않고 임시 순번 대조에만 사용한다.
  const key = typeof call.id === 'string' && call.id.length > 0
    ? createHash('sha256').update(JSON.stringify([hook.conversationId, call.id])).digest('hex')
    : null;
  return { event, tool, key, failed: event === 'PostToolUse' && !!hook.error };
}

const privateTarget =
  /(?:^|[\\/"'\s])(?:\.gemini|\.antigravity|\.agy|\.ssh|\.aws|\.netrc|\.npmrc|\.env(?:\.[\w.-]+)?|credentials\.json|auth\.json|oauth_creds\.json|\.git-credentials)(?=[\\/"'\s]|$)|\/(?:home\/agent|proc|run\/sphinx(?:-agent)?)(?=[/"'\s]|$)|\bagy\s+(?:login|logout)\b/i;

export function responseFor(hook) {
  if (hook?.hookEventName === 'PreToolUse' &&
      privateTarget.test(JSON.stringify(hook.toolCall?.args ?? {}))) {
    return { decision: 'deny', reason: '인증 정보와 실행기 설정에 접근할 수 없습니다.' };
  }
  return {};
}

// 소켓으로 수신한 값도 다시 검사하고 허용된 필드로 새 이벤트를 만든다.
export function eventFor(signal) {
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
