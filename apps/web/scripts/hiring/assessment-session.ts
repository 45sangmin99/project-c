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
