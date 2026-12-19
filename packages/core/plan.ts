export type Plan = {
  from: number;
  notify: boolean;
  sent: boolean;
  gameId: number;
};
export const defaultPlan: Plan = {
  from: 20,
  notify: false,
  sent: false,
  gameId: 3527290,
};
export function availability(ids: number[], from: number) {
  const slots = ids.map((id) => ({
    id,
    from: id === 0 ? from : [20, 19, 21, 20][id % 4],
    to: [24, 23, 24, 23][id % 4],
  }));
  const start = Math.max(...slots.map((s) => s.from)),
    end = Math.min(...slots.map((s) => s.to));
  return { slots, start, end, reminder: start - 1 + ":50" };
}
export function requestPlan(q: string, plan: Plan): Plan | string | null {
  const time = q.match(/(오후|저녁|밤)?(\d{1,2})시(?:부터|이후)/);
  if (!time && !/불러|알림|알려줘|언제|일정|약속|시간맞/.test(q)) return null;
  const notify =
    /불러|알림|전에알려줘|시작하면알려줘/.test(q) && !/언제|알림시간/.test(q);
  if (plan.sent && (time || notify))
    return "미리보기를 종료한 뒤 일정을 바꿔 주세요.";
  const next = { ...plan };
  if (time) {
    const from = Number(time[2]) + (time[1] && Number(time[2]) < 12 ? 12 : 0);
    if (from < 19 || from > 22) return "19시부터 22시 사이에 시작할 수 있어요.";
    next.from = from;
  }
  if (notify) {
    if (
      (/\d+분/.test(q) && q.match(/\d+분/)?.[0] !== "10분") ||
      /시작할때|시작하면/.test(q)
    )
      return "지금은 시작 10분 전 알림만 설정할 수 있어요.";
    next.notify = !/취소|끄기|꺼줘|말아/.test(q);
  }
  return next;
}
