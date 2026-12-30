'use client';
import type { Coach } from '@project-c/contracts';
import Link from 'next/link';
import {
  IconCalendar,
  IconArrowRight,
  IconCheck,
  IconX,
} from '@tabler/icons-react';
import { SkillRadar } from '@/components/report/skill-triangle';
import { CoachGoal } from './coach-goal';
import { type Plan, ongoing, submitted, destination } from './use-practice';
import styles from './practice-trail.module.css';

function week(today: string) {
  const day = new Date(today + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return Array.from('월화수목금토일', (label) => {
    const date = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 1);
    return { date, label };
  });
}
function dayLabel(date: string) {
  return Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8)) + '일';
}
export function PracticeTrail({
  plan,
  coach,
  today,
  onDate,
  clearGoal,
}: {
  plan: Plan;
  coach: Coach | null;
  today: string;
  onDate: (date: string) => void;
  clearGoal: () => void;
}) {
  const { current, rows, assessment, goal, job } = plan;
  const days = week(today);
  const grade = assessment?.grade;
  const due = job?.deadline;
  const weekDates = new Set(days.map((d) => d.date));
  const total = rows.filter(
    (row) => row.submitted && weekDates.has(row.submitted),
  ).length;
  return (
    <section className={styles.trail} aria-label="나의 준비 현황">
      <div className={styles.wrap}>
        <header className={styles.heading}>
          <h2>이번 주 연습</h2>
          <button type="button" onClick={() => onDate(today)}>
            <IconCalendar size={18} />
            {dayLabel(today)}
          </button>
        </header>
        <div className={styles.week}>
          {days.map(({ date, label }) => {
            const completed = rows.some((p) => p.submitted === date);
            const deadline = due === date;
            return (
              <button
                key={date}
                type="button"
                onClick={() => onDate(date)}
                aria-current={date === today ? 'date' : undefined}
                aria-label={
                  dayLabel(date) +
                  ' ' +
                  label +
                  '요일' +
                  (completed ? ' 제출 기록' : '') +
                  (deadline ? ' 지원 마감' : '')
                }
              >
                <span>{label}</span>
                <strong>{Number(date.slice(8))}</strong>
                {completed ? <IconCheck size={15} /> : deadline ? <i /> : null}
              </button>
            );
          })}
        </div>
        <div className={styles.summary}>
          <span>
            진행 중 <b>{rows.filter(ongoing).length}개</b>
          </span>
          <span>
            이번 주 제출 <b>{total}개</b>
          </span>
          {goal && (
            <button
              type="button"
              onClick={clearGoal}
              aria-label="준비 목표 삭제"
            >
              {[goal.company, goal.role].filter(Boolean).join(' ')}{' '}
              <IconX size={15} />
            </button>
          )}
        </div>
        {due && (
          <button
            className={styles.due}
            type="button"
            onClick={() => onDate(due)}
          >
            {dayLabel(due)} 마감 · {job.position}
            <IconCalendar size={16} />
          </button>
        )}
        {current && (
          <Link className={styles.task} href={destination(current)}>
            <div>
              <span>
                {ongoing(current)
                  ? '이어서 풀기'
                  : submitted(current)
                    ? '최근 제출'
                    : '목표와 관련된 과제'}
                　·　{current.client}
              </span>
              <h3>{current.title}</h3>
            </div>
            <IconArrowRight size={22} />
          </Link>
        )}
        {coach && <CoachGoal coach={coach} />}
        <section className={styles.skills} aria-label="AI 활용 역량">
          <div className={styles.radar}>
            <SkillRadar scores={grade?.scores} />
          </div>
          <div>
            <h3>나의 AI 활용 역량</h3>
            {grade && assessment ? (
              <>
                <p>{grade.summary}</p>
                <Link href={'/problems/' + assessment.id + '/result'}>
                  {assessment.client} 평가 리포트 보기 →
                </Link>
              </>
            ) : (
              <p>
                평가가 끝나면 기술·의도·인지 세 영역의 점수와 피드백을 여기서
                확인할 수 있어요.
              </p>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
