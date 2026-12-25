'use client';

import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { joinClassNames } from '@/lib/class-names';
import { IconButton } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import {
  addDays,
  countDaysBetween,
  formatMonth,
  formatMonthDay,
  getDayOfMonth,
  getMonthStart,
  getWeekday,
  getWeekdayIndex,
} from './exam-dates';
import { FieldError } from './field-error';

const LAST_DATE = '2099-12-31';
const QUESTION_MINUTES = 10;
const QUESTION_COUNT = 5;

/** 달력에서 화살표 키로 옮기는 날의 수 */
const ARROW_DAYS: Readonly<Partial<Record<string, number>>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

interface ExamPeriod {
  /** YYYY-MM-DD */
  readonly startsOn: string | null;
  readonly endsOn: string | null;
}

interface PeriodPickerProps extends ExamPeriod {
  /** 빠졌을 때 초점을 옮길 요소의 id */
  readonly id: string;
  /** YYYY-MM-DD. 이보다 앞선 날은 고를 수 없다. */
  readonly today: string;
  /** 고른 문제의 제한 시간. 문제를 고르지 않았으면 null이다. */
  readonly timeLimitMinutes: number | null;
  readonly error?: string;
  readonly onChange: (period: Partial<ExamPeriod>) => void;
}

/** 달력에서 시작일과 마감일을 차례로 누르거나 아래 칸에 입력한다. */
export function PeriodPicker({
  id,
  startsOn,
  endsOn,
  today,
  timeLimitMinutes,
  error,
  onChange,
}: PeriodPickerProps) {
  const [month, setMonth] = useState(() =>
    getMonthStart(startsOn && startsOn > today ? startsOn : today),
  );

  function selectDay(date: string): void {
    const isChoosingEnd = startsOn && !endsOn && date >= startsOn;
    onChange(
      isChoosingEnd ? { endsOn: date } : { startsOn: date, endsOn: null },
    );
  }

  function enterDate(name: keyof ExamPeriod, value: string): void {
    const date = Number.isNaN(Date.parse(value)) ? null : value;
    onChange({ [name]: date });
    if (date && date >= today && date <= LAST_DATE) {
      setMonth(getMonthStart(date));
    }
  }

  const inputProps = {
    type: 'date',
    min: today,
    max: LAST_DATE,
    'aria-invalid': error !== undefined,
    'aria-describedby': `${id}-error`,
  };

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2
        id={`${id}-title`}
        className="title-studio mb-3.5 flex min-h-[39px] items-center"
      >
        응시 기간
      </h2>
      <div className="border-t border-ink pt-2">
        <Calendar
          month={month}
          startsOn={startsOn}
          endsOn={endsOn}
          today={today}
          onMonthChange={setMonth}
          onSelect={selectDay}
        />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3.5">
        <label>
          <span className="label-field mb-[7px] block text-ink">시작</span>
          <TextInput
            {...inputProps}
            id={id}
            value={startsOn ?? ''}
            onChange={(event) => enterDate('startsOn', event.target.value)}
          />
        </label>
        <label>
          <span className="label-field mb-[7px] block text-ink">마감</span>
          <TextInput
            {...inputProps}
            value={endsOn ?? ''}
            onChange={(event) => enterDate('endsOn', event.target.value)}
          />
        </label>
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
      <p className="text-chat mt-3.5 text-muted">
        {describePeriod(startsOn, endsOn)} 시작하면{' '}
        {timeLimitMinutes === null
          ? '문제의 제한 시간 동안'
          : `${timeLimitMinutes}분 동안`}{' '}
        풀고, 제출한 뒤 {QUESTION_MINUTES}분 동안 질문 {QUESTION_COUNT}개에
        답합니다.
      </p>
    </section>
  );
}

function describePeriod(
  startsOn: string | null,
  endsOn: string | null,
): string {
  if (!startsOn || !endsOn || endsOn < startsOn) {
    return '달력에서 시작일과 마감일을 차례로 고르세요. 지원자는 이 기간 중 편한 때에 시작합니다.';
  }
  const dayCount = countDaysBetween(startsOn, endsOn) + 1;
  return dayCount === 1
    ? '지원자는 이날 편한 때에 시작합니다.'
    : `지원자는 이 ${dayCount}일 중 편한 때에 시작합니다.`;
}

interface CalendarProps extends ExamPeriod {
  /** 보고 있는 달의 1일 */
  readonly month: string;
  readonly today: string;
  readonly onMonthChange: (month: string) => void;
  readonly onSelect: (date: string) => void;
}

function Calendar({
  month,
  startsOn,
  endsOn,
  today,
  onMonthChange,
  onSelect,
}: CalendarProps) {
  const daysRef = useRef<HTMLDivElement>(null);
  const [focusedDate, setFocusedDate] = useState(startsOn ?? today);

  const nextMonth = getMonthStart(month, 1);
  const firstSelectable = month < today ? today : month;
  // Tab 키로는 달력에 한 번만 멈추고, 날짜 사이는 화살표 키로 옮긴다.
  const tabStop =
    focusedDate >= firstSelectable && focusedDate < nextMonth
      ? focusedDate
      : firstSelectable;
  const dates = Array.from(
    { length: countDaysBetween(month, nextMonth) },
    (_, index) => addDays(month, index),
  );

  function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
    const days = ARROW_DAYS[event.key];
    if (days === undefined) {
      return;
    }
    event.preventDefault();
    const nextDate = addDays(tabStop, days);
    if (nextDate < today || nextDate > LAST_DATE) {
      return;
    }
    // 달이 바뀌면 새 날짜를 그린 다음에 초점을 옮긴다.
    flushSync(() => {
      setFocusedDate(nextDate);
      onMonthChange(getMonthStart(nextDate));
    });
    daysRef.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${nextDate}"]`)
      ?.focus();
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <IconButton
          label="이전 달"
          disabled={month <= today}
          onClick={() => onMonthChange(getMonthStart(month, -1))}
        >
          <Icon icon={IconChevronLeft} />
        </IconButton>
        <strong aria-live="polite" className="font-[690] text-ink">
          {month.slice(0, 4)}년 {formatMonth(month)}
        </strong>
        <IconButton
          label="다음 달"
          disabled={nextMonth > LAST_DATE}
          onClick={() => onMonthChange(nextMonth)}
        >
          <Icon icon={IconChevronRight} />
        </IconButton>
      </div>
      <div
        aria-hidden="true"
        className="text-caption grid h-[30px] grid-cols-7 items-center text-center text-muted"
      >
        {dates.slice(0, 7).map((_, index) => {
          // 2023년 1월 1일은 일요일이다.
          const weekday = getWeekday(addDays('2023-01-01', index));
          return <span key={weekday}>{weekday}</span>;
        })}
      </div>
      <div
        ref={daysRef}
        role="group"
        aria-label="응시 기간 달력"
        className="grid grid-cols-7 gap-y-1"
        onKeyDown={moveFocus}
      >
        {dates.map((date, index) => {
          const isEdge = date === startsOn || date === endsOn;
          const isInside =
            isEdge ||
            Boolean(startsOn && endsOn && startsOn < date && date < endsOn);
          return (
            <button
              key={date}
              type="button"
              data-date={date}
              disabled={date < today}
              tabIndex={date === tabStop ? 0 : -1}
              aria-label={describeDay(date, startsOn, endsOn)}
              aria-current={date === today ? 'date' : undefined}
              aria-pressed={isInside}
              className={joinClassNames(
                'text-cell h-10 tabular-nums focus-visible:relative',
                isEdge && 'bg-blue-hover font-[720]! text-on-fill',
                isInside &&
                  !isEdge &&
                  'bg-(--type-on-bg) font-semibold! text-(--related-ink)',
                !isInside && 'enabled:hover:bg-soft',
                date === today && 'underline underline-offset-4',
              )}
              style={
                index === 0
                  ? { gridColumnStart: getWeekdayIndex(date) + 1 }
                  : undefined
              }
              onClick={() => {
                setFocusedDate(date);
                onSelect(date);
              }}
            >
              {getDayOfMonth(date)}
            </button>
          );
        })}
      </div>
    </>
  );
}

function describeDay(
  date: string,
  startsOn: string | null,
  endsOn: string | null,
): string {
  const roles = [
    ...(date === startsOn ? ['시작일'] : []),
    ...(date === endsOn ? ['마감일'] : []),
  ];
  return [`${formatMonthDay(date)} ${getWeekday(date)}요일`, ...roles].join(
    ', ',
  );
}
