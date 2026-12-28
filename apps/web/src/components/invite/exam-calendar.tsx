import { joinClassNames } from '@/lib/class-names';
import {
  addDays,
  formatMonth,
  getDayOfMonth,
  getWeekdayIndex,
} from '../company/exam-dates';

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

function listDays(startsOn: string, endsOn: string): readonly string[] {
  const days: string[] = [];
  // YYYY-MM-DD는 글자 순서가 날짜 순서와 같다.
  for (let date = startsOn; date <= endsOn; date = addDays(date, 1)) {
    days.push(date);
  }
  return days;
}

/** 예: 2027년 1월, 2027년 1월~2월, 2026년 12월~2027년 1월 */
function formatMonths(startsOn: string, endsOn: string): string {
  const startYear = startsOn.slice(0, 4);
  const endYear = endsOn.slice(0, 4);
  const start = `${startYear}년 ${formatMonth(startsOn)}`;
  const end = formatMonth(endsOn);
  if (startYear !== endYear) {
    return `${start}~${endYear}년 ${end}`;
  }
  return start.endsWith(` ${end}`) ? start : `${start}~${end}`;
}

interface ExamCalendarProps {
  readonly startsOn: string;
  readonly endsOn: string;
  /** 그림과 같은 뜻의 글 */
  readonly label: string;
  /** 지금 시작할 수 없는 기간은 색을 빼고 그린다. */
  readonly isActive: boolean;
}

/** 응시할 수 있는 날만 달력 모양으로 놓고 마지막 날에 마감을 적는다. */
export function ExamCalendar({
  startsOn,
  endsOn,
  label,
  isActive,
}: ExamCalendarProps) {
  const days = listDays(startsOn, endsOn);
  return (
    <div className="mt-5 border-t border-ink pt-2.5">
      <p className="text-cell font-semibold text-ink">
        {formatMonths(startsOn, endsOn)}
      </p>
      <div
        role="img"
        aria-label={label}
        className="grid grid-cols-7 gap-y-1 tabular-nums"
      >
        {WEEKDAYS.map((weekday) => (
          <span
            key={weekday}
            className="text-caption grid h-8 place-items-center text-muted"
          >
            {weekday}
          </span>
        ))}
        {days.map((date, index) => {
          const day = getDayOfMonth(date);
          const isLast = date === endsOn;
          return (
            <span
              key={date}
              className={joinClassNames(
                'flex h-[62px] flex-col items-center justify-center text-[1.125rem] leading-[1.25]',
                isLast ? 'font-[740]' : 'font-semibold',
                isActive && isLast && 'bg-blue-hover text-on-fill',
                isActive && !isLast && 'bg-(--type-on-bg) text-(--related-ink)',
                !isActive && isLast && 'bg-divider text-ink',
                !isActive && !isLast && 'bg-soft',
              )}
              // 한 주는 월요일에 시작한다. 일요일은 0이라 7번째 칸으로 보낸다.
              style={
                index === 0
                  ? { gridColumnStart: getWeekdayIndex(date) || 7 }
                  : undefined
              }
            >
              {day === 1 && index > 0 ? `${formatMonth(date)} 1일` : day}
              {isLast && (
                <span className="text-[0.75rem] font-semibold">마감</span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
