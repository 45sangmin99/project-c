'use client';
import { useMemo, type ReactNode } from 'react';
import type { Coach } from '@project-c/contracts';
import { PracticeLink } from '@/components/solver/practice/practice-links';
import Link from 'next/link';
import { IconArrowRight, IconX } from '@tabler/icons-react';
import { dayLabel, SkillPyramid, TowerMonth } from './practice-charts';
import { monthlyTowers } from './practice-visuals';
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
  const { current, rows, assessment, goal, job } = plan;
  const month = useMemo(() => monthlyTowers(today, rows), [today, rows]);
  const grade = assessment?.grade;
  const due = job?.deadline;
  return (
    <section className={styles.trail} aria-label="나의 준비 현황">
      <div className={styles.wrap}>
        <div className={styles.practice}>
          <TowerMonth month={month} sample={sample} today={today} due={due} />
          <div className={styles.summary}>
            <span>
              진행 중 <b>{rows.filter(ongoing).length}개</b>
            </span>
            <span>
              학습일 <b>{month.activeDays}일</b>
            </span>
            <span>
              이번 달 제출 <b>{month.total}개</b>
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
            <p className={styles.due}>
              {dayLabel(due)} 마감 · {job.position}
            </p>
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
        </div>
        {coach && <CoachGoal coach={coach} />}
        <section className={styles.skills} aria-label="AI 활용 역량">
          <h3>나의 AI 활용 역량</h3>
          <SkillPyramid grade={grade} />
          <div>
            {grade && assessment ? (
              <>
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
          {children}
        </section>
      </div>
    </section>
  );
}
