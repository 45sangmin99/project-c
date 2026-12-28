const DAY_MS = 86_400_000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

// 이 파일의 날짜는 모두 YYYY-MM-DD다. 시간대 때문에 하루가 밀리지 않도록 UTC로 계산한다.

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 두 날짜의 차이. 같은 날이면 0이다. */
export function countDaysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function getDayOfMonth(date: string): number {
  return new Date(date).getUTCDate();
}

/** 0은 일요일, 6은 토요일이다. */
export function getWeekdayIndex(date: string): number {
  return new Date(date).getUTCDay();
}

export function getWeekday(date: string): string {
  return WEEKDAYS[getWeekdayIndex(date)];
}

/** 그 달의 1일에서 monthOffset만큼 옮긴 달의 1일 */
export function getMonthStart(date: string, monthOffset = 0): string {
  const day = new Date(date);
  return new Date(
    Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + monthOffset, 1),
  )
    .toISOString()
    .slice(0, 10);
}

/** 예: 1월 */
export function formatMonth(date: string): string {
  return `${new Date(date).getUTCMonth() + 1}월`;
}

/** 예: 1월 8일 */
export function formatMonthDay(date: string): string {
  return `${formatMonth(date)} ${getDayOfMonth(date)}일`;
}

/** 예: 1월 4일부터 1월 17일까지 */
export function formatPeriod(startsOn: string, endsOn: string): string {
  return `${formatMonthDay(startsOn)}부터 ${formatMonthDay(endsOn)}까지`;
}
