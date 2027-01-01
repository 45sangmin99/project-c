const dayFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
});

const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** 서버와 브라우저의 시간대가 달라도 같은 글자가 나온다. 예: 12월 29일 */
export function formatKoreanDay(isoTime: string): string {
  return dayFormat.format(new Date(isoTime));
}

/** 예: 2026년 12월 29일 오후 3:20 */
export function formatKoreanTime(isoTime: string): string {
  return timeFormat.format(new Date(isoTime));
}
