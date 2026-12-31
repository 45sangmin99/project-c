'use client';
import { useMemo, type ReactNode } from 'react';
import type { Coach } from '@project-c/contracts';
import { PracticeLink } from '@/components/solver/practice/practice-links';
import { axes } from '@/components/report/triangle-scores';
import Link from 'next/link';
import {
  IconArrowRight,
  IconCalendarCheck,
  IconSend,
  IconProgress,
  IconX,
} from '@tabler/icons-react';
import { TierBadge } from './tier-cat';
import { dayLabel, SkillPyramid } from './practice-charts';
import { ActivityCalendar } from './activity-calendar';
import { SkillGrowth } from './skill-growth';
import {
  dailyScores,
  monthlyTowers,
  recentTowers,
  submissions,
} from './practice-visuals';
import { CoachGoal } from './coach-goal';
import { type Plan, ongoing, submitted, destination } from './use-practice';
import styles from './practice-trail.module.css';

export function PracticeTrail({
  plan,
  coach,
  today,
  clearGoal,
  sample = false,
  children,
}: {
  plan: Plan;
  coach: Coach | null;
  today: string;
  clearGoal: () => void;
  sample?: boolean;
  children?: ReactNode;
}) {
  const { current, rows, goal, job, history } = plan;
  const { month, week, series } = useMemo(() => {
    const records = submissions(rows, history);
    return {
      month: monthlyTowers(today, records),
      week: recentTowers(today, records),
      series: dailyScores(today, records),
    };
  }, [today, rows, history]);
  const latest = series.at(-1);
  const lastReport = history?.find(
    (item) => item.submitted === latest?.date && item.scores,
  );
  // 가장 최근 평가와 같은 과제의 피드백만 연결한다.
  const assessment =
    lastReport && latest
      ? rows.find(
          (row) =>
            row.id === lastReport.problemId &&
            axes.every(
              (axis) => row.grade?.scores[axis] === latest.scores[axis],
            ),
        )
      : plan.assessment;
  const grade = assessment?.grade;
  const due = job?.deadline;
  const stats = [
    {
      name: '진행 중',
      value: rows.filter(ongoing).length,
      unit: '개',
      icon: IconProgress,
    },
    {
      name: '학습일',
      value: month.activeDays,
      unit: '일',
      icon: IconCalendarCheck,
    },
    { name: '이번 달 제출', value: month.total, unit: '개', icon: IconSend },
  ];
  return (
    <section className={styles.trail} aria-label="나의 준비 현황">
      <div className={styles.wrap}>
        <ActivityCalendar
          month={month}
          week={week}
          today={today}
          due={due}
          sample={sample}
        />
        <dl className={styles.summary} aria-label="연습 통계">
          {stats.map(({ name, value, unit, icon: Icon }) => (
            <div key={name}>
              <dt>
                <Icon size={23} stroke={1.75} aria-hidden />
                {name}
              </dt>
              <dd>
                <b>{value}</b>
                {unit}
              </dd>
            </div>
          ))}
        </dl>
        <div className={styles.insights}>
          <section className={styles.skills} aria-label="AI 활용 역량">
            <div className={styles.skillTitle}>
              <h3>나의 AI 활용 역량</h3>
              <TierBadge scores={latest?.scores ?? grade?.scores} />
            </div>
            <SkillPyramid grade={grade} latest={latest?.scores} />
            {grade && assessment ? (
              <Link href={'/problems/' + assessment.id + '/result'}>
                {assessment.client} 평가 리포트 보기 →
              </Link>
            ) : (
              !series.length && (
                <p>
                  첫 평가가 끝나면 세 영역의 점수와 피드백을 확인할 수 있어요.
                </p>
              )
            )}
            {children}
          </section>
          <SkillGrowth series={series} />
        </div>
        {(goal || due) && (
          <div className={styles.goal}>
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
            {due && (
              <p className={styles.due}>
                {dayLabel(due)} 마감 · {job.position}
              </p>
            )}
          </div>
        )}
        {current && (
          <PracticeLink className={styles.task} href={destination(current)}>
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
          </PracticeLink>
        )}
        {coach && <CoachGoal coach={coach} />}
      </div>
    </section>
  );
}
