import { createHash } from 'node:crypto';
import { redactCommand, redactText, sensitive } from './privacy.mjs';

// 검토하지 않은 도구 이름과 임의 필드는 IPC 경계를 넘기지 않는다.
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

function metadataFor(hook, provider = 'antigravity') {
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

// CLI 화면과 대화 파일을 읽지 않는다. 동의한 응시에 대해서만 공식 훅의 허용 필드를 선택한다.
const inputKeys = new Set([
  'command','CommandLine','command_line','file_path','path','AbsolutePath','TargetFile',
  'target_file','DirectoryPath','Cwd','cwd','workdir','pattern','query','SearchPath',
  'start_line','end_line','offset','limit','content','CodeContent','old_string','new_string',
  'TargetContent','ReplacementContent','patch','replace_all',
]);
const outputKeys = new Set([
  'stdout','stderr','output','aggregated_output','exit_code','exitCode','returncode',
  'content','text','message','result','filePath','success','is_error','interrupted',
  'Output','CommandStatus','ExitCode','FileContent','Error',
]);
const reasonCodes = new Set(['missing','unsupported','sensitive','oversize','interrupted']);
const textLimit=128000;
function fieldText(value, keys) {
  if(typeof value==='string') return value;
  if(Array.isArray(value)) {
    // 이미지, 파일 바이너리, 추론 블록, 하위 대화는 가져오지 않는다.
    return value.filter(v=>v?.type==='text' && typeof v.text==='string').map(v=>v.text).join('\n');
  }
  if(!value || typeof value!=='object')return '';
  const parts=[];
  for(const [key,v] of Object.entries(value)) {
    if(!keys.has(key)) continue;
    if(typeof v==='string'||typeof v==='number'||typeof v==='boolean') parts.push(key+': '+v);
    else if(key==='content' && Array.isArray(v)) parts.push(fieldText(v,keys));
  }
  return parts.join('\n');
}
function sanitizeBody(value, command=false) {
  if(typeof value!=='string'||!value.trim())return {omittedReason:'missing'};
  if(value.length>textLimit)return {omittedReason:'oversize'};
  if(privateTarget.test(value) || /<(?:think|thinking|reasoning)>/i.test(value))return {omittedReason:'sensitive'};
  const text=command?redactCommand(value):redactText(value);
  if(!text?.trim())return {omittedReason:'sensitive'};
  return text.length<=textLimit ? {text}:{omittedReason:'oversize'};
}
function bodyFor(hook, signal) {
  const cli=native(signal.provider);
  if(signal.event==='UserPromptSubmit')return sanitizeBody(hook.prompt);
  if(signal.event==='Stop'){
    if(!cli)return {}; // Antigravity의 질문과 최종 응답은 ACP가 제공한다.
    return hook.hook_event_name==='Stop'
      ? sanitizeBody(hook.last_assistant_message)
      : {omittedReason:'interrupted'};
  }
  if(['other','send_command_input','task_boundary','generate_image','browser_subagent'].includes(signal.tool))
    return {omittedReason:'unsupported'};
  const args=cli?hook.tool_input:hook.toolCall?.args;
  if(privateTarget.test(JSON.stringify(args??{}))) return {omittedReason:'sensitive'};
  const before=signal.event==='PreToolUse';
  const command=signal.tool==='run_command';
  const input=fieldText(args,inputKeys);
  if(before) return sanitizeBody(input,command);
  // 도구가 인증값을 레이블 없이 다시 출력할 수 있다.
  if(input && (sensitive(input) || (command && redactCommand(input)!==input)))
    return {omittedReason:'sensitive'};
  const result=cli?hook.tool_response:(hook.toolResult??hook.result??hook.toolResponse);
  return sanitizeBody(fieldText(result??hook.error,outputKeys));
}
export function signalFor(hook, provider='antigravity', details=false) {
  const signal=metadataFor(hook,provider);
  if(!signal || !details) return signal;
  const session=hook.session_id??hook.conversationId;
  const scope=typeof session==='string'&&session ? createHash('sha256').update(session).digest('hex') : undefined;
  return {...signal,scope,...bodyFor(hook,signal)};
}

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
function metadataEvent(signal) {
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

export function eventFor(signal, details=false) {
  const event=metadataEvent(signal);
  if(!event||!details)return event;
  if(event.type==='agent.stop' && signal.provider==='antigravity')return event;
  const body=reasonCodes.has(signal.omittedReason)
    ? {omittedReason:signal.omittedReason}
    : sanitizeBody(signal.text,signal.event==='PreToolUse'&&signal.tool==='run_command');
  if(body.text)event.content.text=body.text;
  if(body.omittedReason)event.omittedReason=body.omittedReason;
  return event;
}
