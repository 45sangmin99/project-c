'use client';

import { notFound } from 'next/navigation';
import { useState } from 'react';
import { axes } from '@/components/report/triangle-scores';
import preview from './preview.module.css';
import styles from '../../../home/home-agent.module.css';
import { PracticeTrail } from '../../../home/practice-trail';
import { personalPlan } from '../../../home/use-practice';

import {
  samplePractice,
  SAMPLE_GRADE,
  SAMPLE_COACH,
} from '../../../home/sample-practice';
const TODAY = '2026-12-31';
export default function PracticePreview() {
  const [scores, setScores] = useState(SAMPLE_GRADE.scores);
  const [showGoal, setShowGoal] = useState(true);
  if (process.env.NODE_ENV !== 'development') notFound();
  return (
    <div className={styles.panelBody}>
      <PracticeTrail
        plan={personalPlan(
          samplePractice(TODAY, scores),
          [],
          showGoal ? { role: '백엔드' } : undefined,
        )}
        sample
        coach={SAMPLE_COACH}
        today={TODAY}
        clearGoal={() => setShowGoal(false)}
      >
        <details className={preview.controls}>
          <summary>예시 점수 조절</summary>
          {axes.map((axis) => (
            <label key={axis}>
              {axis}
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={scores[axis]}
                aria-valuetext={scores[axis] + '점'}
                onChange={(event) =>
                  setScores({
                    ...scores,
                    [axis]: event.currentTarget.valueAsNumber,
                  })
                }
              />
              <output>{scores[axis]}점</output>
            </label>
          ))}
          <button type="button" onClick={() => setScores(SAMPLE_GRADE.scores)}>
            처음 점수로 되돌리기
          </button>
        </details>
      </PracticeTrail>
    </div>
  );
}
