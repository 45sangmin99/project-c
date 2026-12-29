const DAY = 86_400_000;
const calendarDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 접속한 기기의 시간대와 관계없이 한국 날짜를 사용한다. */
export function koreanDate(now: Date): string {
  return calendarDate.format(now);
}

export type AttendanceLog = Record<string, number>;

// 접속 직후부터 30분 미만까지는 가장 연한 초록색으로 표시한다.
export function shade(minutes: number | null): number | 'visit' {
  if (minutes === null) return 0;
  if (minutes >= 5 * 60) return 4;
  if (minutes >= 3 * 60) return 3;
  if (minutes >= 60) return 2;
  if (minutes >= 30) return 1;
  return 'visit';
}

/** 저장 직전의 짧은 구간이 한국 자정을 넘으면 날짜별로 나눈다. */
export function recordVisit(
  log: AttendanceLog,
  start: number,
  end: number,
): AttendanceLog {
  const today = koreanDate(new Date(end));
  const midnight = Date.parse(today + 'T00:00:00+09:00');
  const next = { ...log };
  if (start < midnight) {
    const yesterday = koreanDate(new Date(start));
    next[yesterday] = (next[yesterday] ?? 0) + midnight - start;
  }
  next[today] = (next[today] ?? 0) + end - Math.max(midnight, start);
  if (!(today in log)) {
    const oldest = koreanDate(new Date(end - 364 * DAY));
    for (const date of Object.keys(next)) {
      if (date < oldest) delete next[date];
    }
  }
  return next;
}

interface AttendanceDay {
  readonly date: string;
  readonly weekday: number;
  readonly week: number;
  readonly month: string;
  readonly minutes: number | null;
}

interface AttendanceYear {
  readonly days: readonly AttendanceDay[];
  readonly total: number;
  readonly longest: number;
  readonly current: number;
}

/** 한국 날짜로 변환한 뒤 일요일부터 한 열씩 채운다. 오늘 이후 칸은 비워 둔다. */
export function attendanceYear(
  today: string,
  records: AttendanceLog,
): AttendanceYear {
  const start = Date.parse(today) - 364 * DAY;
  const offset = new Date(start).getUTCDay();
  let total = 0;
  let longest = 0;
  let current = 0;
  const days = Array.from({ length: 365 }, (_, index) => {
    const day = new Date(start + index * DAY);
    const date = day.toISOString().slice(0, 10);
    const minutes = date in records ? Math.floor(records[date] / 60_000) : null;
    if (minutes !== null) {
      total++;
      current++;
      longest = Math.max(longest, current);
    } else {
      current = 0;
    }
    return {
      date,
      weekday: day.getUTCDay(),
      week: Math.floor((index + offset) / 7),
      month: day.getUTCDate() === 1 ? `${day.getUTCMonth() + 1}월` : '',
      minutes,
    };
  });
  return { days, total, longest, current };
}
