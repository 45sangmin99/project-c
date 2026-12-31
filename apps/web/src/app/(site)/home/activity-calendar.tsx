import { useId, useState } from 'react';
import Image from 'next/image';
import { IconChevronDown } from '@tabler/icons-react';
import { dayLabel, TowerMonth } from './practice-charts';
import type { TowerMonthData } from './practice-visuals';
import styles from './practice-trail.module.css';

interface CalendarProps {
  today: string;
  due?: string;
  month: TowerMonthData;
  week: TowerMonthData;
  sample: boolean;
}

export function ActivityCalendar({
  today,
  due,
  month,
  week,
  sample,
}: CalendarProps) {
  const [expanded, setExpanded] = useState(false);
  const [choice, setChoice] = useState<string>();
  const id = useId();
  const perch =
    week.days.find((day) => day.date === choice && day.count)?.date ??
    week.perch;
  const action = expanded ? '접기' : '펼치기';
  const height: React.CSSProperties & { '--peak': number } = {
    '--peak': Math.max(...week.days.map((day) => day.floors)),
  };
  return (
    <section className={styles.practice} aria-label="연습 달력">
      <div id={id}>
        {expanded ? (
          <TowerMonth month={month} today={today} due={due} sample={sample} />
        ) : (
          <>
            <header className={styles.heading}>
              <h2>최근 7일 연습</h2>
              {sample && <small>예시 기록</small>}
              <span>
                {dayLabel(week.days[0].date)} – {dayLabel(today)}
              </span>
            </header>
            <ol
              className={styles.week}
              aria-label="최근 7일 날짜별 제출 수"
              style={height}
            >
              {week.days.map(({ date, count, floors }) => (
                <li key={date}>
                  <button
                    type="button"
                    aria-label={
                      dayLabel(date) +
                      ', 제출 ' +
                      count +
                      '개' +
                      (date === due ? ', 지원 마감' : '')
                    }
                    aria-current={date === today ? 'date' : undefined}
                    aria-pressed={choice === date}
                    onClick={() =>
                      setChoice(choice === date ? undefined : date)
                    }
                  >
                    <span className={styles.tower}>
                      {floors > 0 ? (
                        <Image
                          alt=""
                          unoptimized
                          loading="eager"
                          width={288}
                          height={720}
                          src={
                            '/practice/towers/' +
                            floors +
                            (date === perch ? 'c' : '') +
                            '.webp'
                          }
                        />
                      ) : (
                        <i />
                      )}
                    </span>
                    <span className={styles.record}>
                      <span className={styles.date} data-due={date === due}>
                        {date === today
                          ? '오늘'
                          : Number(date.slice(5, 7)) +
                            '.' +
                            Number(date.slice(8))}
                      </span>
                      <b>{count}개</b>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {!week.total && (
              <p className={styles.hint}>
                문제를 제출하면 그날의 캣타워가 높아져요.
              </p>
            )}
          </>
        )}
      </div>
      <button
        className={styles.expand}
        type="button"
        aria-label={'월간 캘린더 ' + action}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
      >
        {action}
        <IconChevronDown size={16} stroke={2.3} />
      </button>
    </section>
  );
}
