'use client';

import { IconCalendarCheck, IconCheck, IconFlame } from '@tabler/icons-react';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../ui/icon';
import {
  attendanceYear,
  koreanDate,
  shade,
  type AttendanceLog,
} from './attendance';
import { useAttendance } from './attendance-store';
import styles from './attendance-calendar.module.css';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const LEGEND = [
  { level: 0, label: '미접속' },
  { level: 'visit', label: '30분 미만' },
  { level: 1, label: '30분 이상' },
  { level: 2, label: '1시간 이상' },
  { level: 3, label: '3시간 이상' },
  { level: 4, label: '5시간 이상' },
];
const STEPS = new Map([
  ['ArrowUp', -1],
  ['ArrowDown', 1],
  ['ArrowLeft', -7],
  ['ArrowRight', 7],
]);

function duration(minutes: number | null): string {
  if (minutes === null) return '미접속';
  if (minutes === 0) return '1분 미만';
  if (minutes < 60) return minutes + '분';
  return (
    Math.floor(minutes / 60) +
    '시간' +
    (minutes % 60 ? ' ' + (minutes % 60) + '분' : '')
  );
}

export function AttendanceCalendar() {
  const snapshot = useAttendance();
  if (!snapshot) {
    return (
      <div className={styles.loading} role="status">
        출석 기록을 확인하고 있어요.
      </div>
    );
  }
  const message =
    snapshot === 'guest'
      ? '로그인하면 이 브라우저에서 출석이 자동으로 기록돼요.'
      : snapshot === 'auth-error'
        ? '로그인 상태를 확인하지 못해 출석 기록을 불러올 수 없어요.'
        : snapshot === 'unavailable'
          ? '출석 기록을 저장할 수 없어요. 브라우저의 사이트 데이터 설정을 확인해 주세요.'
          : null;
  const today =
    typeof snapshot === 'string' ? koreanDate(new Date()) : snapshot.today;
  return (
    <AttendanceGrid
      today={today}
      log={typeof snapshot === 'string' ? {} : snapshot.log}
      message={message}
    />
  );
}

interface GridProps {
  readonly today: string;
  readonly log: AttendanceLog;
  readonly message: string | null;
}

function AttendanceGrid({ today, log, message }: GridProps) {
  const { days, total, current, longest } = useMemo(
    () => attendanceYear(today, log),
    [today, log],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const latest = days[days.length - 1];
  const active = days.find((day) => day.date === selected) ?? latest;

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const step = STEPS.get(event.key);
    if (step === undefined) return;
    event.preventDefault();
    const buttons = scroll.current?.querySelectorAll('button');
    buttons?.[index + step]?.focus();
  }

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <div className={styles.title}>
          <Icon icon={IconCalendarCheck} size={21} />
          <h3 className="title-part">출석 기록</h3>
          {latest.minutes !== null && (
            <span className={styles.badge}>
              <Icon icon={IconCheck} size={14} />
              오늘 출석 완료
            </span>
          )}
        </div>
        <div className={styles.stats}>
          <span>
            최근 365일 <strong>{total}일</strong>
          </span>
          <span>
            <Icon icon={IconFlame} size={16} />
            현재 연속 <strong>{current}일</strong>
          </span>
          <span>
            최장 연속 <strong>{longest}일</strong>
          </span>
        </div>
      </div>
      <div className={styles.calendar}>
        <div aria-hidden="true" className={styles.weekdays}>
          <span>월</span>
          <span>수</span>
          <span>금</span>
        </div>
        <div ref={scroll} className={styles.scroll}>
          <div
            className={styles.grid}
            role="group"
            aria-label="최근 365일 출석 달력. 방향키로 날짜 이동"
          >
            {days
              .filter((day) => day.month)
              .map((day) => (
                <span
                  aria-hidden="true"
                  key={day.date}
                  className={styles.month}
                  data-last={day.week === 52}
                  style={{ gridColumn: day.week + 1 }}
                >
                  {day.month}
                </span>
              ))}
            {days.map((day, index) => {
              const label =
                day.date +
                ' ' +
                WEEKDAYS[day.weekday] +
                '요일 · ' +
                duration(day.minutes);
              return (
                <button
                  key={day.date}
                  type="button"
                  style={{ gridRow: day.weekday + 2, gridColumn: day.week + 1 }}
                  aria-label={label}
                  title={label}
                  aria-current={day.date === today ? 'date' : undefined}
                  tabIndex={active.date === day.date ? 0 : -1}
                  data-level={shade(day.minutes)}
                  data-selected={active.date === day.date}
                  onFocus={() => setSelected(day.date)}
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') setSelected(day.date);
                  }}
                  onClick={() => setSelected(day.date)}
                  onKeyDown={(event) => move(event, index)}
                />
              );
            })}
          </div>
        </div>
      </div>
      <div className={styles.footer}>
        <span className={styles.detail}>
          {active.date === today ? '오늘 · ' : ''}
          {Number(active.date.slice(5, 7))}월 {Number(active.date.slice(8))}일 (
          {WEEKDAYS[active.weekday]}){' '}
          <strong>{duration(active.minutes)}</strong>
        </span>
        <div
          className={styles.legend}
          role="img"
          aria-label={`이용 시간 순서: ${LEGEND.map(({ label }) => label).join(', ')}`}
        >
          Less
          {LEGEND.map(({ level, label }) => (
            <i key={level} data-level={level} title={label} />
          ))}
          More
        </div>
      </div>
      <p className={styles.note}>
        {message ??
          '이용 시간이 길수록 초록색이 진해져요. 이 브라우저에서 로그인 후 Sphinx 창을 보는 시간만 한국 시간 기준으로 기록해요.'}
      </p>
    </div>
  );
}
