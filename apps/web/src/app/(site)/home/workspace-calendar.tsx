import {
  IconArrowUpRight,
  IconChevronLeft,
  IconChevronRight,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/ui/icon';
import type { Surface } from './home-schema';
import { appData } from './surface-data';
import styles from './workspace-calendar.module.css';

type Day = ReturnType<typeof appData>['selected'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function Agenda({ day, surface }: { day: Day; surface: Surface }) {
  const [index, setIndex] = useState(0);
  const jobs = day.jobs.map((job) => {
    const url = surface.jobs.find((row) => row.id === job.id)?.jobUrl;
    const starts = job.start === day.date;
    const ends = job.deadline === day.date;
    const label =
      [job.company, job.position].filter(Boolean).join(' · ') || '채용 공고';
    return {
      kind: ends ? 'deadline' : starts ? 'start' : 'active',
      status: ends
        ? starts
          ? '시작·마감'
          : '마감'
        : starts
          ? '접수 시작'
          : '접수 중',
      content: url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" title={label}>
          <span>{label}</span>
          <Icon icon={IconArrowUpRight} size={14} />
        </a>
      ) : (
        <span title={label}>{label}</span>
      ),
      priority: ends ? 0 : starts ? 1 : 3,
    };
  });
  const attempts = day.attempts.map((attempt) => {
    const label =
      [attempt.client, attempt.title].filter(Boolean).join(' · ') ||
      '제출한 과제';
    return {
      kind: 'submission',
      status: '제출',
      priority: 2,
      content: attempt.problemId ? (
        <Link href={'/problems/' + attempt.problemId + '/result'} title={label}>
          <span>{label}</span>
          <Icon icon={IconChevronRight} size={14} />
        </Link>
      ) : (
        <span title={label}>{label}</span>
      ),
    };
  });
  const entries = [...jobs, ...attempts].sort(
    (a, b) => a.priority - b.priority,
  );
  const position = index < entries.length ? index : 0;
  const current = entries[position];
  return (
    <div className={styles.agenda} aria-live="polite">
      <time dateTime={day.date}>
        {Number(day.date.slice(5, 7))}월 {day.day}일
      </time>
      {current ? (
        <>
          <b data-kind={current.kind}>{current.status}</b>
          <div className={styles.details}>{current.content}</div>
        </>
      ) : (
        <div className={styles.details}>등록된 일정이 없어요.</div>
      )}
      {entries.length > 1 && (
        <button
          type="button"
          aria-label={`다음 일정 보기, 전체 ${entries.length}건 중 ${position + 1}번째`}
          onClick={() => setIndex((position + 1) % entries.length)}
        >
          {position + 1}/{entries.length}
          <Icon icon={IconChevronRight} size={14} />
        </button>
      )}
    </div>
  );
}

export function WorkspaceCalendar({
  surface,
  date,
  onDate,
}: {
  surface: Surface;
  date: string;
  onDate: (date: string) => void;
}) {
  const { days, month, today, prev, next, selected } = appData(surface, {
    month: date.slice(0, 7),
    date,
  });
  const monthNumber = Number(month.slice(5));
  return (
    <section className={styles.calendar} aria-label="일정 달력">
      <div className={styles.body}>
        <header className={styles.controls}>
          <strong aria-live="polite">
            {month.slice(0, 4)}년 {monthNumber}월
          </strong>
          <button
            type="button"
            aria-label="이전 달"
            disabled={month === prev}
            onClick={() => onDate(prev + '-01')}
          >
            <Icon icon={IconChevronLeft} size={16} />
          </button>
          <button type="button" onClick={() => onDate(today)}>
            오늘
          </button>
          <button
            type="button"
            aria-label="다음 달"
            disabled={month === next}
            onClick={() => onDate(next + '-01')}
          >
            <Icon icon={IconChevronRight} size={16} />
          </button>
        </header>
        <div className={styles.legend}>
          <span data-kind="start">접수 시작</span>
          <span data-kind="deadline">마감</span>
          <span data-kind="submission">제출</span>
        </div>
        <div className={styles.week}>
          {WEEKDAYS.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <div className={styles.days}>
          {days.map((day) => {
            const summary = [
              ...day.starts.map((job) => (job.company ?? '') + ' 접수 시작'),
              ...day.deadlines.map((job) => (job.company ?? '') + ' 마감'),
              ...day.attempts.map(
                (attempt) => (attempt.title ?? '과제') + ' 제출',
              ),
            ].join(', ');
            return (
              <button
                key={day.date}
                type="button"
                style={{ gridColumn: day.weekday + 1 }}
                onClick={() => onDate(day.date)}
                aria-current={day.date === today ? 'date' : undefined}
                aria-pressed={day.date === selected.date}
                title={summary || undefined}
                aria-label={`${monthNumber}월 ${day.day}일 ${WEEKDAYS[day.weekday]}요일 ${summary}`.trim()}
              >
                <span className={styles.number}>{day.day}</span>
                <span className={styles.marks} aria-hidden="true">
                  {day.starts.length > 0 && <i data-kind="start" />}
                  {day.deadlines.length > 0 && <i data-kind="deadline" />}
                  {day.attempts.length > 0 && <i data-kind="submission" />}
                </span>
              </button>
            );
          })}
        </div>
        <Agenda day={selected} surface={surface} key={selected.date} />
      </div>
    </section>
  );
}
