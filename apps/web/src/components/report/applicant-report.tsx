'use client';

import { useState } from 'react';
import { PanelHeading } from '../ui/layout';
import { ReportHeader } from './report-header';
import styles from './report.module.css';
import { ScoreEvidence, type SkillEvidence } from './score-evidence';
import { ScoreRadar } from './score-radar';
import { SKILLS, type Skill, type SkillScores } from './skills';

interface ApplicantReportProps {
  readonly applicant: string;
  readonly details: readonly string[];
  readonly tags: readonly string[];
  readonly scores: SkillScores;
  readonly evidences: Readonly<Record<Skill, SkillEvidence | null>>;
}

/** 합격과 불합격, 순위, 채용 추천은 표시하지 않는다. */
export function ApplicantReport({
  applicant,
  details,
  tags,
  scores,
  evidences,
}: ApplicantReportProps) {
  const [skill, setSkill] = useState<Skill>(SKILLS[0]);
  return (
    <>
      <ReportHeader
        title={`${applicant} 평가 리포트`}
        details={details}
        tags={tags}
      />
      <div className={styles.columns}>
        <section>
          <PanelHeading
            title="역량별 점수"
            aside={<span className="text-caption">각 100점 만점</span>}
          />
          <ScoreRadar scores={scores} selected={skill} onSelect={setSkill} />
        </section>
        <ScoreEvidence skill={skill} evidence={evidences[skill]} />
      </div>
    </>
  );
}
