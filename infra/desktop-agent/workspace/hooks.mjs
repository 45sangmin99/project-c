import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createInterface } from 'node:readline';
import { clean } from './privacy.mjs';

// 공식 이벤트 형식만 변환한다. Hook → 사이드카 전송 수단은 결정 전이다.
export function hookRecord(hook) {
  const type = {
    PreToolUse: 'tool.call',
    PostToolUse: 'tool.result',
    Stop: 'agent.stop',
  }[hook.hookEventName];
  if (!type) return null;
  const tool = hook.toolCall;
  const id = typeof tool?.id === 'string' ? tool.id : null;
  const key = id ? 'tool/' + hook.conversationId + '/' + id : undefined;
  const content = clean({
    tool: tool?.name,
    callId: id,
    conversation: hook.conversationId,
    root: hook.rootConversationId,
    model: hook.modelName,
    ...(type === 'tool.call' ? { args: tool?.args } : {}),
    ...(type === 'tool.result'
      ? { result: hook.result, error: hook.error }
      : {}),
  });
  return {
    type,
    actor: 'AI',
    source: 'hook',
    content,
    link: type === 'tool.call' ? key : undefined,
    parent: type === 'tool.result' ? key : undefined,
  };
}

// 원본 로그를 수집하지 않고 일치가 확인된 메시지 수만 반환한다.
export async function compareTranscript(hook, lines) {
  if (!/^[\da-f-]{36}$/i.test(hook.conversationId)) return null;
  const expected =
    '/home/agent/.gemini/antigravity-cli/brain/' +
    hook.conversationId +
    '/.system_generated/logs/transcript.jsonl';
  if (hook.transcriptPath !== expected) return null;
  const file = await open(
    expected,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== 11000) return null;
    const candidates = new Set(
      lines.filter((text) => typeof text === 'string' && text),
    );
    const seen = new Set();
    const inspect = (value) => {
      if (typeof value === 'string' && candidates.has(value)) seen.add(value);
      else if (value && typeof value === 'object')
        Object.values(value).forEach(inspect);
    };
    const reader = createInterface({
      input: file.createReadStream({ autoClose: false }),
      crlfDelay: Infinity,
    });
    for await (const row of reader) {
      try {
        inspect(JSON.parse(row));
      } catch {
        /* 불완전한 행은 일치로 세지 않는다. */
      }
    }
    return { matched: seen.size, compared: candidates.size };
  } finally {
    await file.close();
  }
}
