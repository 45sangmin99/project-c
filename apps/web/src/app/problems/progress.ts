import { z } from 'zod';
import { loadWork } from './1024/session';
import { readSession } from './1025/scenario';
const draftSchema = z.object({
  answer: z.string().default(''),
  submitted: z.boolean().default(false),
  log: z
    .array(
      z.object({ who: z.string(), question: z.string(), reply: z.string() }),
    )
    .default([]),
});
export type Draft = z.infer<typeof draftSchema>;
export function readDraft(id: string): Draft {
  return draftSchema.parse(
    JSON.parse(localStorage.getItem('judge:practice:' + id) ?? '{}'),
  );
}
export function writeDraft(id: string, draft: Draft): void {
  localStorage.setItem('judge:practice:' + id, JSON.stringify(draft));
}
export function statusFor(id: string): string {
  try {
    if (id === '1025') {
      const work = readSession();
      if (work.phase === 'done') {
        return '완료';
      }
      return work.elapsed ||
        work.updated ||
        work.notes ||
        work.turns.length ||
        work.source ||
        work.archive
        ? '진행 중'
        : '미응시';
    }
    if (id === '1024') {
      const w = loadWork();
      return w.submitted
        ? '완료'
        : w.elapsed ||
            w.chat.length ||
            w.agent.length ||
            w.claude.length ||
            w.source ||
            w.notes ||
            w.reviews.length ||
            w.answers.some(Boolean)
          ? '진행 중'
          : '미응시';
    }
    const d = readDraft(id);
    return d.submitted
      ? '완료'
      : d.answer || d.log.length
        ? '진행 중'
        : '미응시';
  } catch {
    return '확인 불가';
  }
}
