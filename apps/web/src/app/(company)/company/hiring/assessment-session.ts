import { z } from 'zod';
export const designJobId = 'demo-product-design-2027';
export const phases = ['미응시', '응시 중', '제출 완료', '채점 완료'] as const;
export type Entry = {
  examName?: string;
  examId?: string;
  start: string;
  end: string;
  reminded?: boolean;
  interview?: boolean;
} & (
  | { state: '채점 완료'; reportIndex: number }
  | { state: Exclude<(typeof phases)[number], '채점 완료'> }
);
export type Flow =
  { mode: 'send'; ids: string[] } | { mode: 'status' | 'results' };
export function localDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(9, 0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function ongoingEntries(ids: string[]) {
  const start = localDate(-2),
    end = localDate(2);
  const entries = new Map<string, Entry>();
  ids.forEach((id, i) => {
    const index = (i * 17) % 39;
    entries.set(
      id,
      index < 16
        ? { state: '채점 완료', reportIndex: i, start, end }
        : {
            state: index < 19 ? '제출 완료' : index < 31 ? '응시 중' : '미응시',
            start,
            end,
          },
    );
  });
  return entries;
}
export function canRemind(entry: Entry, now: number) {
  return (
    entry.state === '미응시' &&
    !entry.reminded &&
    new Date(entry.start).getTime() <= now &&
    now < new Date(entry.end).getTime()
  );
}
export function canSendAt(start: string, end: string, now: number) {
  const deadline = new Date(end).getTime();
  return new Date(start).getTime() < deadline && deadline > now;
}

// 시연 탭에서 바뀌는 정보만 저장한다. 지원자 이름, 연락처, 성적은 저장하지 않는다.
const historySchema = z.array(
  z.tuple([
    z.string(),
    z.object({
      start: z.iso.datetime({ local: true }),
      end: z.iso.datetime({ local: true }),
      examName: z.string().optional(),
      examId: z.string().optional(),
      reminded: z.boolean().optional(),
      interview: z.boolean().optional(),
    }),
  ]),
);
export function restoreEntries(
  raw: string,
  seed: Map<string, Entry>,
  eligible: Set<string>,
) {
  const saved = historySchema.parse(JSON.parse(raw));
  const next = new Map(seed);
  for (const [id, item] of saved) {
    const prior = seed.get(id);
    if (prior) {
      next.set(id, {
        ...prior,
        reminded: item.reminded,
        interview: prior.state === '채점 완료' && item.interview,
      });
    } else if (eligible.has(id)) {
      next.set(id, {
        examName: item.examName,
        examId: item.examId,
        start: item.start,
        end: item.end,
        reminded: item.reminded,
        state: '미응시',
      });
    }
  }
  return next;
}
export function encodeEntries(entries: Map<string, Entry>) {
  return JSON.stringify(
    Array.from(
      entries,
      ([id, { start, end, reminded, interview, examName, examId }]) => [
        id,
        { start, end, reminded, interview, examName, examId },
      ],
    ),
  );
}
