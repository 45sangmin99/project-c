import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createInterface } from 'node:readline';
import { eventFor, signalFor } from './hook-signal.mjs';

// 실행 중인 Hook과 동일한 허용 목록으로만 기록을 만든다.
export function hookRecord(hook) {
  return eventFor(signalFor(hook));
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
