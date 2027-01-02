import { protectedPath, unsafeInput } from '@project-c/contracts/observation';
import { z } from 'zod';
import type { Event } from './workspace-evidence.js';

const patch = z
  .object({
    start: z.int().nonnegative().optional(),
    offset: z.int().nonnegative().optional(),
    removed: z.string(),
    added: z.string(),
  })
  .refine((p) => (p.start === undefined) !== (p.offset === undefined));
type Change = {
  sequence: number;
  type: string;
  path: string;
  attribution: 'confirmed' | 'duringTool';
  diff: z.infer<typeof patch>;
};
export type ReviewChanges = { files: Change[]; omitted: number };

// 모델로 보낼 자료만 제한한다. 저장된 이벤트와 사용자 작업 기록은 바꾸지 않는다.
const MAX_CHANGE_CHARS = 64000;
const MAX_CHANGES = 128;
export class ChangeCollector {
  private readonly requests = new Map<string, ReviewChanges | null>();
  private remaining = MAX_CHANGE_CHARS;
  private count = 0;

  record(event: Event) {
    const { type, content, turnId, actor, toolCallId, sequence } = event;
    if (type === 'chat.send' && typeof content.requestId === 'string') {
      const id = content.requestId;
      // 재사용된 요청 ID에는 서로 다른 작업이 섞일 수 있다.
      this.requests.set(
        id,
        this.requests.has(id) ? null : { files: [], omitted: 0 },
      );
      return;
    }
    if (
      !turnId ||
      event.source !== 'file' ||
      actor === 'USER' ||
      !['file.create', 'file.modify', 'file.delete'].includes(type)
    )
      return;
    const entry = this.requests.get(turnId);
    if (!entry) return;
    const { path } = content;
    if (
      content.binary ||
      event.omittedReason ||
      !toolCallId ||
      this.count >= MAX_CHANGES ||
      typeof path !== 'string' ||
      protectedPath(path)
    ) {
      entry.omitted++;
      return;
    }
    const parsed = patch.safeParse(content.diff);
    if (!parsed.success) {
      entry.omitted++;
      return;
    }
    const diff = parsed.data;
    const size = path.length + diff.added.length + diff.removed.length;
    if (size > this.remaining || unsafeInput({ path, diff })) {
      entry.omitted++;
      return;
    }
    entry.files.push({
      sequence,
      type,
      path,
      attribution: actor === 'AI' ? 'confirmed' : 'duringTool',
      diff,
    });
    this.count++;
    this.remaining -= size;
  }

  forRequest(id?: string) {
    const entry = id ? this.requests.get(id) : null;
    return entry && (entry.files.length || entry.omitted) ? entry : undefined;
  }
}
